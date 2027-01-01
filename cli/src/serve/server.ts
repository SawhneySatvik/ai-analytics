// The server behind `agentmon serve`. Two addresses of OpenAI's API, answered by the
// agents installed here. It only listens on this machine, and only to who has the key.

import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

import { isLocalRequest } from "@core/localOnly";
import type { Served, ServedUsage } from "@core/sources/serve";
import { hasToken } from "../web/token.js";
import { readQuestion, Refusal, shapes, type Question } from "./chat.js";
import type { Found, Route } from "./route.js";

export interface Limits {
  /** requests that are answered at the same time */
  atOnce: number;
  /** requests that may wait for that */
  waiting: number;
  /** seconds from the start of an answer to its end */
  seconds: number;
  /** bytes of a request */
  asked: number;
  /** characters of an answer */
  answered: number;
}
export const LIMITS: Limits = { atOnce: 2, waiting: 16, seconds: 600, asked: 4 * 1024 * 1024, answered: 4 * 1024 * 1024 };
/** How long what an agent said about itself is believed. */
const FRESH_MS = 5 * 60_000;
const LOOK_MS = 60_000;

/** Lets a few through at a time, the rest in the order they came. */
export class Line {
  private inside = 0;
  private readonly queue: (() => void)[] = [];
  constructor(
    private readonly atOnce: number,
    private readonly waiting: number,
  ) {}
  /** Resolves with what to call on the way out. */
  async enter(signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    if (this.inside >= this.atOnce) {
      if (this.queue.length >= this.waiting) throw new Refusal(429, "queue_full", `${this.atOnce} requests are being answered and ${this.waiting} are waiting. Ask again in a moment.`, { again: 5 });
      await new Promise<void>((go, leave) => {
        const turn = () => (signal.removeEventListener("abort", gone), go());
        const gone = () => {
          this.queue.splice(this.queue.indexOf(turn), 1);
          leave(signal.reason as Error);
        };
        this.queue.push(turn);
        signal.addEventListener("abort", gone, { once: true });
      });
    } else this.inside++;
    let left = false;
    return () => {
      if (left) return;
      left = true;
      // Whoever is next takes this place, so nobody can slip in between.
      const next = this.queue.shift();
      if (next) next();
      else this.inside--;
    };
  }
}

/** The agents, and what they last said about themselves. */
export class Agents {
  private readonly known = new Map<Route, { at: number; found: Promise<Found> }>();
  constructor(readonly routes: readonly Route[]) {}

  look(r: Route, fresh = false): Promise<Found> {
    const k = this.known.get(r);
    if (k && !fresh && Date.now() - k.at < FRESH_MS) return k.found;
    const found = r.look(AbortSignal.timeout(LOOK_MS)).catch((e): Found => ({ state: "left-out", why: e instanceof Error && e.name !== "TimeoutError" ? e.message : "it did not say what it has" }));
    this.known.set(r, { at: Date.now(), found });
    return found;
  }
  async models(): Promise<string[]> {
    const all = await Promise.all(this.routes.map(async (r) => ({ r, found: await this.look(r) })));
    return all.flatMap(({ r, found }) => (found.state === "ready" ? found.models.map((m) => `${r.id}/${m.id}`) : []));
  }

  /** The agent a name belongs to, and its own name for the model. It is never another agent's, nor another model. */
  async find(q: Question): Promise<{ route: Route; q: Question }> {
    const [id, ...rest] = q.model.split("/");
    const model = rest.join("/");
    const route = this.routes.find((r) => r.id === id);
    const unknown = (more: string) => new Refusal(404, "model_not_found", `There is no model "${q.model.slice(0, 100)}" here. ${more} GET /v1/models lists them.`, { param: "model" });
    if (!route || !model) throw unknown(id === "claude" ? "Claude Code only answers when agentmon serve is started with --claude." : `Names start with the agent, as in codex/…${this.routes.length > 1 ? ` or ${this.routes.at(-1)!.id}/…` : ""}.`);
    let found = await this.look(route);
    const has = () => found.state === "ready" && (found.models.some((m) => m.id === model) || !!route.alsoTakes?.(model));
    // It may have been signed in, or got a new model, since.
    if (!has()) found = await this.look(route, true);
    if (found.state !== "ready") throw new Refusal(found.state === "signed-out" ? 403 : 404, found.state === "signed-out" ? "agent_signed_out" : "model_not_found", `${route.name} cannot answer: ${found.why}.`, { param: "model" });
    if (!has()) throw unknown(`${route.name} does not list it.`);
    if (q.effort !== null) {
      const efforts = found.models.find((m) => m.id === model)?.efforts ?? [];
      if (!efforts.includes(q.effort)) throw new Refusal(400, "unsupported_parameter", `"reasoning_effort" cannot be ${efforts.length ? `"${q.effort.slice(0, 40)}" for ${q.model}. It takes ${efforts.join(", ")}` : `set for ${q.model}: ${route.name} does not say what it takes`}. Nothing is ignored quietly, so leave it out.`, { param: "reasoning_effort" });
    }
    return { route, q: { ...q, model } };
  }
}

function read(req: IncomingMessage, most: number): Promise<string> {
  return new Promise((done, fail) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on("data", (d: Buffer) => {
      size += d.length;
      if (size <= most) return void parts.push(d);
      parts.length = 0;
      fail(new Refusal(413, "too_large", `A request can hold ${Math.round(most / 1024 / 1024)} MB.`));
      req.resume();
    });
    req.on("end", () => done(Buffer.concat(parts).toString("utf8")));
    req.on("error", fail);
  });
}

export interface Serving {
  token: string;
  agents: Agents;
  limits: Limits;
  count: (s: Served) => void;
  /** Aborted when agentmon is told to stop. */
  stopped: AbortSignal;
}

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const TOO_LONG = "TimeoutError";

export function serving(s: Serving) {
  const line = new Line(s.limits.atOnce, s.limits.waiting);

  const send = (res: ServerResponse, status: number, body: object, headers: Record<string, string> = {}) => {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, { "content-type": "application/json", ...NO_STORE, ...headers });
    res.end(JSON.stringify(body));
  };
  const modelOf = (id: string) => ({ id, object: "model", created: 0, owned_by: id.split("/")[0] });

  async function chat(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const asked = readQuestion(await read(req, s.limits.asked));
    const gone = new AbortController();
    res.once("close", () => gone.abort(new Error("the app hung up")));
    const waiting = AbortSignal.any([gone.signal, s.stopped]);
    const { route, q } = await s.agents.find(asked);
    const leave = await line.enter(waiting);

    const limit = AbortSignal.timeout(s.limits.seconds * 1000);
    const tooMuch = new AbortController();
    const signal = AbortSignal.any([waiting, limit, tooMuch.signal]);
    const id = `chatcmpl-${randomUUID()}`;
    const shape = shapes(id, Math.floor(Date.now() / 1000));
    let model = q.model;
    let usage: ServedUsage | null = null;
    let usd: number | undefined;
    let text = "";
    let size = 0;
    const event = (data: object | string) => {
      // Not before there is something to say, so that what goes wrong until then is a proper error.
      if (!res.headersSent) res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", ...NO_STORE, "x-accel-buffering": "no" });
      if (!res.destroyed) res.write(`data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`);
    };
    const name = () => `${route.id}/${model}`;
    try {
      const finish = await route.answer(
        q,
        {
          by: (m) => (model = m),
          used: (u, cost) => {
            if (!(u.input || u.output || u.cacheRead || u.cacheWrite)) return; // it never got that far
            usage = u;
            usd = cost;
          },
          text: (piece) => {
            if (signal.aborted) return;
            size += piece.length;
            if (size > s.limits.answered) return tooMuch.abort(new Refusal(502, "answer_too_long", "The answer grew too long, so it was stopped."));
            if (!q.stream) text += piece;
            else {
              if (!res.headersSent) event(shape.piece(name(), { role: "assistant", content: "" }));
              event(shape.piece(name(), { content: piece }));
            }
          },
        },
        signal,
      );
      signal.throwIfAborted();
      if (!q.stream) return send(res, 200, shape.whole(name(), text, finish, usage));
      if (!res.headersSent) event(shape.piece(name(), { role: "assistant", content: "" }));
      event(shape.piece(name(), {}, finish));
      if (q.countInStream && usage) event(shape.count(name(), usage));
      event("[DONE]");
      res.end();
    } catch (e) {
      // Once it is stopped, whatever the program says about that is beside the point.
      const why = signal.aborted ? signal.reason : e;
      const r = refusalOf(why, s);
      if (!res.headersSent) throw r;
      event(r.body); // an answer that broke off must not look like one that ended
      res.end();
    } finally {
      leave();
      // One that got nowhere used nothing. One that broke off did, even if nobody knows how much.
      if (usage || size) s.count({ id, at: Date.now(), agent: route.id, model, usage, ...(usd !== undefined && { usd }) });
    }
  }

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    if (!isLocalRequest(headers)) throw new Refusal(403, "forbidden", "agentmon only answers programs on this computer, and no web page. Ask from your app's server.");
    const at = new URL(req.url ?? "/", "http://127.0.0.1").pathname.replace(/\/$/, "");
    if (!hasToken(req.headers.authorization, [s.token])) throw new Refusal(401, "invalid_api_key", "This needs the key that agentmon serve names when it starts: Authorization: Bearer, and what is in ~/.agentmon/serve-token.");
    const only = (method: string) => {
      if (req.method !== method) throw new Refusal(405, "method_not_allowed", `${at} only takes ${method}.`);
    };
    if (at === "/v1/models") {
      only("GET");
      return send(res, 200, { object: "list", data: (await s.agents.models()).map(modelOf) });
    }
    if (at.startsWith("/v1/models/")) {
      only("GET");
      const id = decodeURIComponent(at.slice("/v1/models/".length));
      if ((await s.agents.models()).includes(id)) return send(res, 200, modelOf(id));
      throw new Refusal(404, "model_not_found", `There is no model "${id.slice(0, 100)}" here.`, { param: "model" });
    }
    if (at === "/v1/chat/completions") {
      only("POST");
      return chat(req, res);
    }
    throw new Refusal(404, "not_found", "agentmon serve has /v1/models and /v1/chat/completions, and nothing else of OpenAI's API.");
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      await answer(req, res);
    } catch (e) {
      const r = refusalOf(e, s);
      send(res, r.status, r.body, { ...r.headers, ...(r.status === 401 && { "www-authenticate": 'Bearer realm="agentmon"' }) });
    }
  };
}

function refusalOf(e: unknown, s: Serving): Refusal {
  if (e instanceof Refusal) return e;
  if (s.stopped.aborted) return new Refusal(503, "stopping", "agentmon serve is stopping.");
  if (e instanceof URIError) return new Refusal(400, "invalid_request", "The address is not written correctly.");
  if (e instanceof Error && e.name === TOO_LONG) return new Refusal(504, "timeout", `The answer took longer than ${s.limits.seconds} seconds, so it was stopped.`);
  return new Refusal(500, "failed", e instanceof Error ? e.message : String(e));
}

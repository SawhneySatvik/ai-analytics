// The server behind `agentmon web`: one page, its files, and the numbers. It only
// listens on this machine, answers only this machine's own pages, and only reads.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { checkup } from "@core/doctor";
import { SECTIONS } from "@core/explore";
import { isLocalHost, isLocalRequest } from "@core/localOnly";
import { setParseProgress, type ParseProgress } from "@core/sources/pool";
import { buildTokenYear } from "@core/tokenYear/build";
import { parsePeriod } from "@core/tokenYear/period";
import type { Snapshot } from "@core/types";
import { toWire } from "@core/wire";
import { MOVED } from "../../../src/web/address.js";
import { dashboardPage, SECURITY } from "../../../src/web/page.js";
import { ledgerIsOn, loadSnapshot } from "../data.js";
import { keptStory } from "../draw.js";
import { ApiError, localApi, ROOT } from "./api.js";
import { hasToken } from "./token.js";

const HOST = "127.0.0.1";
const TYPES: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

/** The bundled page: `web/` next to the published bundle. */
export const WEB_DIR = fileURLToPath(new URL("./web/", import.meta.url));

/** Every file there is, by the address it is served at. Nothing else can be asked for. */
function filesIn(dir: string): Map<string, { type: string; body: Buffer }> {
  const files = new Map<string, { type: string; body: Buffer }>();
  const add = (at: string, file: string) => {
    const type = TYPES[path.extname(file)];
    if (type) files.set(at, { type, body: readFileSync(path.join(dir, file)) });
  };
  for (const name of readdirSync(dir)) add(name.endsWith(".svg") ? `/${name}` : `/app/${name}`, name);
  for (const name of readdirSync(path.join(dir, "fonts"))) add(`/fonts/${name}`, `fonts/${name}`);
  return files;
}

interface Answer {
  status?: number;
  headers?: Record<string, string>;
  body?: string | Buffer;
  /** Takes over the connection, for an answer that stays open. */
  stream?: (res: ServerResponse) => void;
}
const json = (value: unknown, headers: Record<string, string> = {}, status = 200): Answer => ({ status, headers: { "content-type": "application/json", ...headers }, body: typeof value === "string" ? value : JSON.stringify(value) });
const text = (status: number, body: string, headers: Record<string, string> = {}): Answer => ({ status, headers: { "content-type": "text/plain; charset=utf-8", ...headers }, body: `${body}\n` });

export interface Keys {
  /** For programs, kept from run to run. */
  api: string;
  /** For the page, and only as long as this runs. */
  page: string;
  /** Gets the page its key, once. */
  code: string;
}

/** The keys open /api/v1, which can hold text from sessions. */
export function dashboard(keys: Keys, dir = WEB_DIR) {
  const files = filesIn(dir);
  const page = dashboardPage();
  const run = Date.now().toString(36);
  let codes = [keys.code];

  const sizes = new Map<string, ParseProgress>();
  setParseProgress((p) => sizes.set(p.source, p));

  // The snapshot is the same object until a log changes, so it is only written out once.
  let last: { snap: Snapshot; etag: string; body: string } | null = null;
  let turn = 0;
  const current = async () => {
    const snap = await loadSnapshot();
    if (last?.snap !== snap) last = { snap, etag: `"${run}-${++turn}"`, body: JSON.stringify(toWire(snap)) };
    return last;
  };

  const api: Record<string, (req: IncomingMessage, query: URLSearchParams) => Promise<Answer> | Answer> = {
    "/api/snapshot": async (req) => {
      const { etag, body } = await current();
      return req.headers["if-none-match"] === etag ? { status: 304, headers: { etag } } : json(body, { etag, "x-agentmon-ledger": ledgerIsOn() ? "on" : "off" });
    },
    "/api/progress": () => json({ done: [...sizes.values()].reduce((n, p) => n + p.bytes, 0), total: [...sizes.values()].reduce((n, p) => n + p.totalBytes, 0) }),
    "/api/coverage": async () => {
      await loadSnapshot();
      return json(await checkup());
    },
    "/api/page-key": (_, query) => {
      if (!hasToken(`Bearer ${query.get("code")}`, codes)) return json({ error: "That code has been used, or never was one." }, {}, 403);
      codes = [];
      return json({ key: keys.page });
    },
    "/api/words": async (_, query) => {
      const period = parsePeriod(query.get("period") ?? "");
      if (!period?.days) return json({ error: "That is not a period." }, {}, 400);
      const { snap } = await current();
      return json((await keptStory(buildTokenYear(snap, period), undefined, snap))?.words ?? null);
    },
  };

  const v1 = localApi(loadSnapshot);
  const refused = (e: ApiError, headers: Record<string, string> = {}) => json({ error: { code: e.code, message: e.message, ...e.more } }, headers, e.status);
  async function answerV1(req: IncomingMessage, url: URL, local: boolean): Promise<Answer> {
    if (!local) return refused(new ApiError(403, "forbidden", "agentmon does not answer other websites."));
    if (url.pathname === `${ROOT}/openapi.json`) return json(v1.openapi);
    if (!hasToken(req.headers.authorization, [keys.api, keys.page])) return refused(new ApiError(401, "unauthorized", "This needs a key: Authorization: Bearer, and what is in ~/.agentmon/api-token."), { "www-authenticate": 'Bearer realm="agentmon"' });
    try {
      const a = v1.answer(url.pathname, url.searchParams);
      if (a === null) return refused(new ApiError(404, "not_found", `There is nothing at this address. ${ROOT}/openapi.json says what there is.`));
      if (a !== "listen") return json(await a);
      return { headers: { "content-type": "text/event-stream" }, stream: v1.listen };
    } catch (e) {
      return refused(e instanceof ApiError ? e : e instanceof URIError ? new ApiError(400, "bad_request", "The address is not written correctly.") : new ApiError(500, "failed", e instanceof Error ? e.message : String(e)));
    }
  }

  async function answer(req: IncomingMessage): Promise<Answer> {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    if (!isLocalHost(headers)) return text(403, "agentmon only answers this computer.");
    if (req.method !== "GET" && req.method !== "HEAD") return text(405, "agentmon only reads.", { allow: "GET, HEAD" });
    const url = new URL(req.url ?? "/", `http://${HOST}`);
    const at = url.pathname;
    if (at === ROOT || at.startsWith(`${ROOT}/`)) return answerV1(req, url, isLocalRequest(headers));
    if (Object.hasOwn(api, at)) return isLocalRequest(headers) ? api[at](req, url.searchParams) : text(403, "agentmon does not answer other websites.");
    const file = files.get(at);
    if (file) return { headers: { "content-type": file.type }, body: file.body };
    const name = at.replace(/^\/|\/$/g, "");
    if (SECTIONS.some((s) => s.id === name)) return { headers: page.headers, body: page.html };
    const now = name === "" ? "year" : Object.hasOwn(MOVED, name) ? MOVED[name] : null;
    return now ? { status: 302, headers: { location: `/${now}` } } : text(404, "There is nothing at this address. The dashboard starts at /year.");
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    let a: Answer;
    try {
      a = await answer(req);
    } catch (e) {
      a = json({ error: e instanceof Error ? e.message : String(e) }, {}, 500);
    }
    res.writeHead(a.status ?? 200, { "cache-control": "no-store", ...SECURITY, ...a.headers });
    if (a.stream && req.method === "GET") return a.stream(res);
    res.end(req.method === "HEAD" ? undefined : a.body);
  };
}

export const isBuilt = (dir = WEB_DIR) => existsSync(path.join(dir, "app.js"));

/** Listen on `port`, or on the next free one when it was only a suggestion. */
export async function listen(port: number, exact: boolean, handler: ReturnType<typeof dashboard>): Promise<{ server: Server; port: number }> {
  for (let p = port; ; p++) {
    const server = createServer((req, res) => void handler(req, res));
    const error = await new Promise<NodeJS.ErrnoException | null>((done) => {
      server.once("error", done);
      server.listen({ host: HOST, port: p, exclusive: true }, () => done(null));
    });
    if (!error) return { server, port: (server.address() as { port: number }).port };
    if (error.code !== "EADDRINUSE" || exact || p >= port + 20) throw error;
  }
}

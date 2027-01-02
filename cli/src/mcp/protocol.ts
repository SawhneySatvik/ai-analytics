// The Model Context Protocol over stdin and stdout, for a server that only has
// tools: one JSON object to a line, both ways. It speaks the revision that opens
// with a handshake (which Claude Code and Codex use) and the 2026-07-28 one that
// has none. Written here because the official library brings about 95 packages,
// and this command is mostly run through npx.

import { createInterface } from "node:readline";

export interface Schema {
  type: "string" | "boolean" | "object" | "array";
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, Schema>;
  required?: readonly string[];
  additionalProperties?: false;
  items?: Schema;
}

export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Schema;
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: false };
  /** `client` is the name that the calling program gives itself, if it does. */
  run: (args: Record<string, unknown>, client: string | null) => Promise<string>;
}

export interface Server {
  name: string;
  title: string;
  version: string;
  instructions: string;
  tools: readonly Tool[];
}

/** Something the caller can put right; the text goes back to the agent. */
export class ToolError extends Error {}

const HANDSHAKE = ["2025-11-25", "2025-06-18", "2024-11-05"];
const CURRENT = "2026-07-28";
const META = "io.modelcontextprotocol";
const DAY_MS = 86_400_000;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

class RpcError extends Error {
  constructor(readonly code: number, message: string, readonly data?: Json) {
    super(message);
  }
}

/** The first thing wrong with a value, in words an agent can act on. */
export function mismatch(value: unknown, schema: Schema, at = "arguments"): string | null {
  const kind = Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
  if (kind !== schema.type) return `${at} must be ${schema.type === "array" || schema.type === "object" ? "an" : "a"} ${schema.type}, not ${kind}.`;
  if (schema.enum && !schema.enum.includes(value as string)) return `${at} must be one of ${schema.enum.join(", ")}.`;
  if (schema.items) {
    for (const [i, v] of (value as unknown[]).entries()) {
      const wrong = mismatch(v, schema.items, `${at}[${i}]`);
      if (wrong) return wrong;
    }
  }
  if (schema.type === "object") {
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value as Json)) {
      if (!Object.hasOwn(props, k)) {
        const known = Object.keys(props);
        return `${at} has no "${k.slice(0, 40)}". ${known.length ? `It takes ${known.join(", ")}.` : "It takes nothing."}`;
      }
      const wrong = mismatch(v, props[k], k);
      if (wrong) return wrong;
    }
    const missing = schema.required?.find((k) => !Object.hasOwn(value as Json, k));
    if (missing) return `"${missing}" is missing.`;
  }
  return null;
}

/** What is known about the other end. One process serves one client. */
export interface Peer {
  client: string | null;
}

async function call(server: Server, params: Json, peer: Peer): Promise<Json> {
  const tool = server.tools.find((t) => t.name === params.name);
  if (!tool) throw new RpcError(-32602, `Unknown tool. This server has ${server.tools.map((t) => t.name).join(", ")}.`);
  const args = params.arguments ?? {};
  const wrong = mismatch(args, tool.inputSchema);
  const say = (text: string, isError: boolean) => ({ content: [{ type: "text", text }], isError });
  if (wrong) return say(wrong, true);
  try {
    return say(await tool.run(args as Json, peer.client), false);
  } catch (e) {
    if (e instanceof ToolError) return say(e.message, true);
    // The cause may name a file, and so a project. It stays in the server's own log.
    process.stderr.write(`agentmon mcp: ${tool.name}: ${(e as Error)?.stack ?? e}\n`);
    return say("agentmon could not finish that. The reason is in the server's log.", true);
  }
}

/** The answer to one message, or null for a notification, which gets none. */
export async function answer(message: unknown, server: Server, peer: Peer = { client: null }): Promise<Json | null> {
  if (!isObject(message) || message.jsonrpc !== "2.0") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Not a JSON-RPC 2.0 request." } };
  }
  const { id, method } = message;
  if (typeof method !== "string") return null; // a reply to something we never ask
  if (id === undefined) return null;
  const params = isObject(message.params) ? message.params : {};
  try {
    return { jsonrpc: "2.0", id, result: await dispatch(method, params, server, peer) };
  } catch (e) {
    const known = e instanceof RpcError;
    return { jsonrpc: "2.0", id, error: { code: known ? e.code : -32603, message: known ? e.message : "Internal error.", ...(known && e.data ? { data: e.data } : {}) } };
  }
}

async function dispatch(method: string, params: Json, server: Server, peer: Peer): Promise<Json> {
  const { name, title, version, instructions } = server;
  const meta = isObject(params._meta) ? params._meta : {};
  const asked = meta[`${META}/protocolVersion`];
  const stateless = asked !== undefined || method === "server/discover";
  if (stateless) {
    if (typeof asked !== "string" || !isObject(meta[`${META}/clientCapabilities`])) {
      throw new RpcError(-32602, `_meta needs ${META}/protocolVersion and ${META}/clientCapabilities.`);
    }
    if (asked !== CURRENT) throw new RpcError(-32022, "Unsupported protocol version.", { supported: [CURRENT], requested: asked });
  }
  const info = method === "initialize" ? params.clientInfo : meta[`${META}/clientInfo`];
  if (isObject(info) && typeof info.name === "string") peer.client = info.name;
  const done = (result: Json, lasts = false): Json =>
    stateless ? { resultType: "complete", ...result, _meta: { [`${META}/serverInfo`]: { name, title, version } }, ...(lasts ? { ttlMs: DAY_MS, cacheScope: "public" } : {}) } : result;

  switch (method) {
    case "server/discover":
      return done({ supportedVersions: [CURRENT], capabilities: { tools: {} }, instructions }, true);
    case "initialize":
      return {
        protocolVersion: HANDSHAKE.includes(params.protocolVersion as string) ? params.protocolVersion : HANDSHAKE[0],
        capabilities: { tools: {} },
        serverInfo: { name, title, version },
        instructions,
      };
    case "ping":
      return {};
    case "tools/list":
      return done({ tools: server.tools.map(({ run: _run, ...t }) => t) }, true);
    case "tools/call":
      return done(await call(server, params, peer));
    default:
      throw new RpcError(-32601, `No method "${method.slice(0, 60)}".`);
  }
}

/** Serve until the client closes our input, then finish what is under way. */
export async function serve(server: Server, input: NodeJS.ReadableStream, output: NodeJS.WritableStream): Promise<void> {
  const working = new Set<Promise<void>>();
  const peer: Peer = { client: null };
  const send = (reply: Json | null) => void (reply && output.write(`${JSON.stringify(reply)}\n`));
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Not JSON." } });
      continue;
    }
    const job = answer(message, server, peer).then(send);
    working.add(job);
    void job.finally(() => working.delete(job));
  }
  await Promise.all(working);
}

// The local dashboard serves session titles and project paths with no login, so
// the API answers this machine only. Binding to 127.0.0.1 stops other computers;
// these checks stop other websites open in the same browser, including ones that
// point their own domain at 127.0.0.1 (DNS rebinding).

import { NextResponse } from "next/server";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostOf(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value.includes("://") ? value : `http://${value}`).host;
  } catch {
    return null;
  }
}

export function isLocalRequest(headers: Headers): boolean {
  const host = hostOf(headers.get("host"));
  if (!host || !LOCAL.has(host.replace(/:\d+$/, ""))) return false;
  const origin = headers.get("origin");
  if (origin && hostOf(origin) !== host) return false;
  const site = headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

type Handler = (req: Request) => Promise<Response>;

/** Wrap an API route: refuse foreign callers, and turn failures into JSON. */
export function localOnly(handler: Handler): Handler {
  return async (req) => {
    if (!isLocalRequest(req.headers)) {
      return NextResponse.json({ error: "agentmon answers this computer only" }, { status: 403 });
    }
    try {
      return await handler(req);
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : "could not read usage" }, { status: 500 });
    }
  };
}

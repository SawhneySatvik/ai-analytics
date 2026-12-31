// `agentmon web` serves session titles and project folders with no login, so it
// answers this machine only. Listening on 127.0.0.1 stops other computers; these
// checks stop other websites open in the same browser, including ones that point
// their own domain at 127.0.0.1 (DNS rebinding).

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostOf(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value.includes("://") ? value : `http://${value}`).host;
  } catch {
    return null;
  }
}

/** Asked for by an address on this machine. Enough for the empty page, so that a link to it opens. */
export function isLocalHost(headers: Headers): boolean {
  const host = hostOf(headers.get("host"));
  return !!host && LOCAL.has(host.replace(/:\d+$/, ""));
}

/** And not by a page of another site. Needed for anything that holds data. */
export function isLocalRequest(headers: Headers): boolean {
  if (!isLocalHost(headers)) return false;
  const origin = headers.get("origin");
  if (origin && hostOf(origin) !== hostOf(headers.get("host"))) return false;
  const site = headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

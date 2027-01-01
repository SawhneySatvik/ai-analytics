// The key to what holds text from sessions. It reaches the page behind the # of the address
// agentmon opens or prints, and is taken out of the address at once, so that it is in no
// bookmark and no copied link. It ends when that run of agentmon does.

const KEPT = "agentmon-key";

const keep = (key: string) => {
  try {
    localStorage.setItem(KEPT, key);
  } catch {
    // Then only what needs no key works.
  }
};

/** An address that agentmon opens itself holds a code that gets the key once, since other accounts can see what a program was started with. */
async function fetchKey(code: string): Promise<void> {
  const res = await fetch(`/api/page-key?code=${encodeURIComponent(code)}`, { cache: "no-store" }).catch(() => null);
  if (res?.ok) keep(((await res.json()) as { key: string }).key);
}

let coming: Promise<void> | undefined;
if (!HOSTED) {
  const q = new URLSearchParams(location.hash.slice(1));
  const [key, code] = [q.get("key"), q.get("code")];
  if (key || code) {
    q.delete("key");
    q.delete("code");
    history.replaceState(history.state, "", `${location.pathname}${q.size ? `#${q}` : ""}`);
  }
  if (key) keep(key);
  else if (code) coming = fetchKey(code);
}

export async function pageKey(): Promise<string> {
  await coming;
  try {
    return localStorage.getItem(KEPT) ?? "";
  } catch {
    return "";
  }
}

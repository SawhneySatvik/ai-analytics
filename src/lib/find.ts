// Jump to anything: how a typed word is matched against the names of every
// section, project, session, model and setting. Each dashboard says where a
// place leads in its own terms.

export interface Place<Go> {
  kind: string;
  name: string;
  /** More to find it by, shown when there is room. */
  note?: string;
  day?: string;
  go: Go;
}
/** Before anything is typed only the first ones show. */
export interface Places<Go> {
  always: Place<Go>[];
  rest: Place<Go>[];
}

/** How well `query` fits: together beats scattered, and early beats late. Minus infinity when it does not. */
export function score(query: string, text: string): number {
  const t = text.toLowerCase();
  const at = t.indexOf(query);
  if (at >= 0) return 1000 - at * 3 - (t.length - query.length) + (at === 0 || t[at - 1] === " " ? 50 : 0);
  let [from, run, sum] = [0, 0, 0];
  for (const ch of query) {
    const i = t.indexOf(ch, from);
    if (i < 0) return -Infinity;
    run = i === from ? run + 1 : 0;
    sum += 1 + run;
    from = i + 1;
  }
  return sum - from * 0.1;
}

/** Names first, then whatever has every word somewhere. Sessions stay in order of date, since many share a name. */
export function matching<Go>(p: Places<Go>, query: string): Place<Go>[] {
  const q = query.trim().toLowerCase();
  if (!q) return p.always;
  const words = q.split(/\s+/);
  const fits = (x: Place<Go>) => {
    const name = x.name.toLowerCase();
    const all = `${name} ${x.note?.toLowerCase() ?? ""} ${x.day?.toLowerCase() ?? ""}`;
    const anywhere = words.every((w) => all.includes(w)) ? 500 : -Infinity;
    return x.kind === "Session" ? (name.includes(q) ? 500 : anywhere) : Math.max(score(q, x.name), anywhere);
  };
  return [...p.always, ...p.rest]
    .map((place, i) => ({ place, i, score: fits(place) }))
    .filter((x) => x.score > -Infinity)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.place);
}

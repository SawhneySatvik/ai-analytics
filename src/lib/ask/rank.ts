// Which of the things that were said answer a question best. Ordinary text search: how
// many of the words that say something stand close together, and how rare those are in
// this project. What a person said, and what they decided, counts for more than what an
// agent wrote. Nothing is guessed: too few of the words is no answer.

import { quickLook, words, type Term } from "./words";

/** person: typed by them. answer: to a question an agent asked. plan: one they agreed to. agent: what it wrote to them. */
export type Who = "person" | "answer" | "plan" | "agent";

export interface Candidate<T> {
  who: Who;
  at: number;
  /** all of it, or one piece of something long */
  text: string;
  /** where the piece begins, and where in the whole the best of it is, once the secrets are out */
  start: number;
  from: number;
  to: number;
  score: number;
  of: T;
}

const WEIGHT: Record<Who, number> = { answer: 1.35, plan: 1.3, person: 1.25, agent: 1 };
/** Letters that the best part may span. */
const SPAN = 420;
/** Longer than this is taken apart, so that words far from each other do not count as together. */
const PIECE = 1800;
/** Kept while reading. More than can ever be shown, and little enough to hold. */
const KEPT = 600;
/** Of all that the question's words say, how much has to be there. */
const ENOUGH = 0.5;
/** An answer this much worse than the best one is not worth reading. */
const CLOSE = 0.5;

interface Hit {
  term: number;
  from: number;
  to: number;
  at: number;
}

/** Long text in pieces, cut between lines or sentences where there is one. Together they are the text. */
export function pieces(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > PIECE) {
    const head = rest.slice(0, PIECE);
    const cut = [head.lastIndexOf("\n\n"), head.lastIndexOf("\n"), head.lastIndexOf(". ") + 1, head.lastIndexOf(" ")].find((i) => i > PIECE / 2) ?? PIECE;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  out.push(rest);
  return out;
}

const MARK = /\[removed: [^\]\n]{1,40}\]/g;

export class Ranking<T> {
  private seems: (text: string) => boolean;
  /** first word of a form → the forms that start with it */
  private starts = new Map<string, { term: number; form: string[] }[]>();
  private found: number[];
  private looked = 0;
  private kept: { c: Candidate<T>; hits: Hit[] }[] = [];

  constructor(
    private terms: Term[],
    /** takes secrets out; only text that may hold an answer is put through it */
    private clean: (text: string) => string,
  ) {
    this.seems = quickLook(terms);
    this.found = terms.map(() => 0);
    for (const [term, t] of terms.entries()) {
      for (const form of t.forms) this.starts.set(form[0], [...(this.starts.get(form[0]) ?? []), { term, form }]);
    }
  }

  add(who: Who, at: number, said: string, of: T): void {
    this.looked += Math.max(1, Math.round(said.length / PIECE));
    if (!this.seems(said)) return;
    // From here on only the cleaned text counts, also for how rare a word is. So a secret
    // that is asked for is not there, as far as anybody can tell.
    let next = 0;
    for (const text of pieces(this.clean(said))) {
      const start = next;
      next += text.length;
      const hits = this.hitsIn(text);
      if (!hits.length) continue;
      for (const t of new Set(hits.map((h) => h.term))) this.found[t]++;
      this.kept.push({ c: { who, at, text, start, from: 0, to: 0, score: 0, of }, hits });
    }
    if (this.kept.length > KEPT * 2) this.kept = this.scored().slice(0, KEPT);
  }

  private hitsIn(text: string): Hit[] {
    const plain = text.replace(MARK, (m) => " ".repeat(m.length)); // our own words are not theirs
    const all = words(plain);
    const at = new Map<number, string[]>();
    for (const w of all) at.set(w.at, [...(at.get(w.at) ?? []), w.key]);
    const out: Hit[] = [];
    for (const w of all) {
      for (const { term, form } of this.starts.get(w.key) ?? []) {
        let next = w.at + w.parts;
        if (!form.slice(1).every((key) => at.get(next++)?.includes(key))) continue;
        const to = form.length === 1 ? w.to : Math.max(...all.filter((x) => x.at === next - 1).map((x) => x.to));
        if (!out.some((h) => h.term === term && h.from === w.from)) out.push({ term, from: w.from, to, at: w.at });
      }
    }
    return out;
  }

  /** Where in a text the words of the question are. */
  marks(text: string): [number, number][] {
    const out: [number, number][] = [];
    for (const { from, to } of this.hitsIn(text).sort((a, b) => a.from - b.from)) {
      const last = out.at(-1);
      if (last && from <= last[1]) last[1] = Math.max(last[1], to);
      else out.push([from, to]);
    }
    return out;
  }

  /** How much each word says: a lot when it is rare here, or nowhere at all. */
  private worth(): number[] {
    return this.terms.map((t, i) => t.weight * Math.max(0.4, Math.log(1 + (this.looked - this.found[i] + 0.5) / (this.found[i] + 0.5))));
  }

  private scored(): { c: Candidate<T>; hits: Hit[] }[] {
    const worth = this.worth();
    const all = worth.reduce((n, w) => n + w, 0);
    for (const { c, hits } of this.kept) {
      let best = { has: 0, from: 0, to: 0, close: 0, n: 0 };
      for (let a = 0; a < hits.length; a++) {
        const seen = new Map<number, number>();
        let has = 0;
        let close = 0;
        for (let b = a; b < hits.length && hits[b].to - hits[a].from <= SPAN; b++) {
          const h = hits[b];
          if (!seen.has(h.term)) has += worth[h.term];
          // Two words of the question in a row, as it has them, say more than the two apart.
          if (b > a && h.term === hits[b - 1].term + 1 && h.at - hits[b - 1].at <= 2) close = 1;
          seen.set(h.term, (seen.get(h.term) ?? 0) + 1);
          if (has > best.has || (has === best.has && (close > best.close || (close === best.close && b - a + 1 > best.n && hits[b].to - hits[a].from <= SPAN / 2)))) best = { has, from: hits[a].from, to: h.to, close, n: b - a + 1 };
        }
      }
      const share = all ? best.has / all : 0;
      const missesExact = this.terms.some((t, i) => t.exact && !hits.some((h) => h.term === i));
      Object.assign(c, { from: c.start + best.from, to: c.start + best.to, score: share < ENOUGH - 1e-9 || missesExact ? 0 : WEIGHT[c.who] * share * (1 + 0.15 * best.close + 0.04 * Math.min(4, best.n)) });
    }
    return this.kept.sort((a, b) => b.c.score - a.c.score || b.c.at - a.c.at);
  }

  /** The answers, best first. Of two that are nearly as good, the later one leads. */
  best(): Candidate<T>[] {
    const good = this.scored().filter(({ c }) => c.score > 0);
    const top = good[0]?.c.score ?? 0;
    const times = good.map(({ c }) => c.at).filter((t) => t > 0);
    const [first, last] = [Math.min(...times), Math.max(...times)];
    const late = (at: number) => (at > 0 && last > first ? (at - first) / (last - first) : 0);
    return good
      .map(({ c }) => ({ ...c, score: c.score * (1 + 0.04 * late(c.at)) }))
      .filter((c) => c.score >= top * CLOSE)
      .sort((a, b) => b.score - a.score);
  }
}

/** What a quote says, to hold it against another: its words in pairs, and those that turn or change what it means. */
export interface Gist {
  pairs: Set<string>;
  firm: string;
}
const TURNS = new Set("not no never dont don doesn didn won can cannot cant shouldn isn aren without instead except unless stop avoid nicht kein keine nie pas jamais sans non nunca sin не нет без".split(" "));

export function gistOf(text: string): Gist {
  const keys = words(text).filter((w) => w.parts === 1).map((w) => w.key);
  return { pairs: new Set([...keys, ""].map((k, i) => `${keys[i - 1] ?? ""} ${k}`)), firm: keys.filter((k) => TURNS.has(k) || /\d/.test(k)).join(" ") };
}

/** Whether two quotes say the same in nearly the same words, in the same order. Better twice than one for two that differ. */
export function alike(a: Gist, b: Gist): boolean {
  if (a.firm !== b.firm) return false;
  let both = 0;
  for (const p of a.pairs) if (b.pairs.has(p)) both++;
  return both / (a.pairs.size + b.pairs.size - both) >= 0.85;
}

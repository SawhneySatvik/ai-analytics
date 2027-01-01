// Words, as a search compares them. No dictionary and no model: letters without their
// accents, word endings cut by rule, and names such as checkoutTotal or src/checkout.ts
// taken apart, so that each is found whole and by its parts.

/** A word, or a part of a name, and where it stands in the text. */
export interface Word {
  key: string;
  /** its place in the row of parts, and how many of them it spans */
  at: number;
  parts: number;
  from: number;
  to: number;
}

const ASCII = /^[\x00-\x7f]*$/;
/** Without capitals and accents. Changes how long a text is, so places are kept before it. */
export const fold = (s: string): string => (ASCII.test(s) ? s : s.normalize("NFKD").replace(/\p{M}/gu, "")).toLowerCase();

/** The commonest English verbs that change more than their ending. Found by any of their forms. */
const FORMS = ["use uses used using", "choose chose chosen", "write wrote written", "break broke broken", "make made", "go went gone", "keep kept", "run ran", "build built", "send sent", "take took taken", "give gave given", "find found", "throw threw thrown", "say said", "think thought", "leave left", "hold held", "do did done", "see saw seen", "know knew known", "begin began begun", "lose lost", "mean meant", "split splitting", "get got gotten", "buy bought", "pay paid", "drive drove driven", "fall fell fallen", "hide hid hidden", "read reading", "set setting", "put putting", "cut cutting"];
const BASE = new Map(FORMS.flatMap((row) => row.split(" ").map((form) => [form, row.split(" ")[0]] as const)));

/** What is left of an English word without its ending. Right for other languages too, as long as both sides are cut alike. */
export function stem(word: string): string {
  const base = BASE.get(word);
  if (base) return base;
  if (word.length < 4 || /[^a-z]/.test(word)) return word;
  let w = word;
  if (/ies$/.test(w) && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (/(?:x|z|ch|sh|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (/[^sui]s$/.test(w)) w = w.slice(0, -1);
  const cut = /^(.*[aeiouy].*)(?:ing|(?<!e)ed)$/.exec(w)?.[1];
  if (cut && cut.length >= 3) w = cut;
  if (w.length >= 6) w = w.replace(/([ts])ion$/, "$1");
  if (w.length >= 4) w = w.replace(/e$/, "").replace(/y$/, "i");
  return w.replace(/([b-df-hj-np-tv-z])\1$/, "$1"); // dropped → drop, add → ad
}

/** Written without spaces, so every two letters are taken as a word. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const WORD = /[\p{L}\p{N}\p{M}_]+/gu;
/** checkoutTotal, HTTPServer, snake_case */
const PART = /\p{Lu}+(?!\p{Ll})|\p{Lu}?[\p{Ll}\p{M}]+|[\p{Lo}\p{Lm}\p{M}]+|\p{N}+/gu;

/** Every word of a text, and every part of its names. */
export function words(text: string): Word[] {
  const out: Word[] = [];
  let at = 0;
  for (const m of text.matchAll(WORD)) {
    const word = m[0];
    const from = m.index;
    if (UNSPACED.test(word)) {
      const letters = [...word];
      let i = from;
      for (let n = 0; n < Math.max(1, letters.length - 1); n++) {
        const pair = letters.slice(n, n + 2).join("");
        out.push({ key: fold(pair), at: at++, parts: 1, from: i, to: i + pair.length });
        i += letters[n].length;
      }
      continue;
    }
    // Most words have one part, and only a capital inside, an underscore or a digit can change that.
    const parts = /[a-z\p{Ll}]\p{Lu}|\p{Lu}{2}\p{Ll}|_|\p{N}/u.test(word) ? [...word.matchAll(PART)] : [];
    const whole = word.replace(/_/g, "");
    if (whole) out.push({ key: stem(fold(whole)), at, parts: Math.max(1, parts.length), from, to: from + word.length });
    if (parts.length > 1) for (const [n, p] of parts.entries()) out.push({ key: stem(fold(p[0])), at: at + n, parts: 1, from: from + p.index, to: from + p.index + p[0].length });
    at += Math.max(1, parts.length);
  }
  return out;
}

// ── a question ───────────────────────────────────────────────────────────────

/** One thing to look for. Any of its forms will do; a form is words that have to follow each other. */
export interface Term {
  forms: string[][];
  /** how much it says: a name says more than a word that everybody uses */
  weight: number;
  /** in quotation marks: nothing without it is an answer */
  exact: boolean;
}

const list = (s: string) => new Set(s.split(" "));
/** Words of a question that say nothing about its answer. */
const EMPTY = list("a about after again all also am an and any are aren as at be because been before being but by can could couldn d did didn do does doesn doing don done else ever for from had hadn has hasn have haven having he her here him his how i if in instead into is isn it its just ll m may me might more most much must my no not now of on once one only or other our out over please re s shall she should shouldn so some still t tell than that the their them then there these they this those to too until up us ve very was wasn we were weren what when where whether which while who whom whose why will with won would wouldn yes yet you your yours");
/** Words that the question uses for what the answer may call something else: a little is better than nothing. */
const LIGHT = list("add agree ask change choose decide drop fix get give go handle keep know make mean move pick put remove say see set start stop switch take talk think try use want work way thing reason time");
const LIGHT_KEYS = new Set([...LIGHT].map(stem));

const sequence = (text: string) => {
  const all = words(text);
  const end = all.reduce((n, w) => Math.max(n, w.at + w.parts), 0);
  // Its smallest parts, one after the other.
  return Array.from({ length: end }, (_, at) => all.filter((w) => w.at === at).sort((a, b) => a.parts - b.parts)[0]?.key).filter((k): k is string => !!k);
};

/** What a question asks for. Empty when it only holds words that everybody uses all the time. */
export function readQuestion(question: string): Term[] {
  const terms: Term[] = [];
  const add = (t: Term) => {
    if (t.forms[0].length && !terms.some((x) => x.forms[0].join(" ") === t.forms[0].join(" "))) terms.push(t);
  };
  const rest = question.replace(/"([^"]+)"|“([^”]+)”|«([^»]+)»/g, (_, a?: string, b?: string, c?: string) => {
    add({ forms: [sequence(a ?? b ?? c ?? "")], weight: 1.5, exact: true });
    return " ";
  });
  const loose = rest.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/['’](?:s|re|ve|ll|d|m|t)$/i, "")).filter(Boolean);
  for (const [i, word] of loose.entries()) {
    const parts = sequence(word);
    const whole = stem(fold(word));
    if (EMPTY.has(fold(word).split(/['’]/)[0]) || !parts.length) continue;
    const isName = parts.length > 1 || /\d/.test(word) || (i > 0 && /\p{Lu}/u.test(word));
    const last = word.split(/[/\\]/).at(-1)!;
    const forms = [parts, ...(parts.length > 1 && /^[\p{L}\p{N}_]+$/u.test(word) ? [[stem(fold(word.replace(/_/g, "")))]] : []), ...(last !== word && last ? [sequence(last)] : [])];
    add({ forms, weight: isName ? 1.6 : LIGHT_KEYS.has(whole) ? 0.5 : 1, exact: false });
  }
  return terms;
}

/** Finds out quickly that a text has none of the words, which is how it nearly always is. */
export function quickLook(terms: Term[]): (text: string) => boolean {
  const starts = new Set<string>();
  for (const key of terms.flatMap((t) => t.forms.map((f) => f.reduce((a, b) => (b.length > a.length ? b : a))))) {
    for (const row of [key, ...(FORMS.find((f) => f.split(" ")[0] === key)?.split(" ") ?? [])]) {
      // The last letter of a cut word may not be in the word: stori, story.
      starts.add(row.length > 3 ? row.slice(0, -1) : row);
    }
  }
  const find = new RegExp([...starts].map((s) => s.replace(/[^\p{L}\p{N}]/gu, "\\$&")).join("|") || "$^", "u");
  return (text) => find.test(fold(text));
}

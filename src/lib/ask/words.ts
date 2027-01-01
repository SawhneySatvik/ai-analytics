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
/**
 * Without capitals and accents. Changes how long a text is, so places are kept before it.
 * Only the accents of Latin, Greek and Cyrillic go: in other scripts a mark is a letter of its own.
 */
export const fold = (s: string): string => (ASCII.test(s) ? s : s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")).toLowerCase();

/** The commonest English verbs that change more than their ending. Found by any of their forms. */
const FORMS = ["use uses used using", "choose chose chosen", "write wrote written", "break broke broken", "make made", "go went gone", "keep kept", "run ran", "build built", "send sent", "take took taken", "give gave given", "find found", "throw threw thrown", "say said", "think thought", "leave left", "hold held", "do did done", "see saw seen", "know knew known", "begin began begun", "lose lost", "mean meant", "split splitting", "get got gotten", "buy bought", "pay paid", "drive drove driven", "fall fell fallen", "hide hid hidden", "read reading", "set setting", "put putting", "cut cutting"];
const BASE = new Map(FORMS.flatMap((row) => row.split(" ").map((form) => [form, row.split(" ")[0]] as const)));

/** What is left of an English word without its ending. Right for other languages too, as long as both sides are cut alike. */
export function stem(word: string): string {
  const base = BASE.get(word);
  if (base) return base;
  if (word.length < 3 || /[^a-z]/.test(word)) return word;
  let w = word;
  if (/ies$/.test(w) && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (/(?:x|z|ch|sh|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (/[^sui]s$/.test(w) && w.length > 3) w = w.slice(0, -1);
  const cut = /^(.*[aeiouy].*)(?:ing|(?<!e)ed)$/.exec(w)?.[1];
  if (cut && cut.length >= 3) w = cut;
  const verb = w === word ? undefined : (BASE.get(w) ?? BASE.get(`${w}e`) ?? BASE.get(w.replace(/([b-df-hj-np-tv-z])\1$|(?<=o)e$/, "$1"))); // keeps, writing, running, goes
  if (verb) return verb;
  if (w.length >= 6) w = w.replace(/([ts])ion$/, "$1");
  if (w.length >= 4) w = w.replace(/e$/, "").replace(/y$/, "i");
  return w.replace(/([b-df-hj-np-tv-z])\1$/, "$1"); // dropped → drop, add → ad
}

/** Written without spaces, or with endings that hang on a word, so every two letters are taken as one. */
export const UNSPACED = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}\\p{Script=Hangul}ー々";
const IS_UNSPACED = new RegExp(`^[${UNSPACED}]`, "u");
/** Names in Latin letters stand in such text without a space too. */
const WORD = new RegExp(`[${UNSPACED}][${UNSPACED}\\p{M}]*|(?:(?![${UNSPACED}])[\\p{L}\\p{N}\\p{M}_])+`, "gu");
/** checkoutTotal, HTTPServer, snake_case */
const PART = /\p{Lu}+(?!\p{Ll})|\p{Lu}?[\p{Ll}\p{M}]+|[\p{Lo}\p{Lm}\p{M}]+|\p{N}+/gu;

/** Every word of a text, and every part of its names. With `single`, also each letter of a script without spaces. */
export function words(text: string, single = false): Word[] {
  const out: Word[] = [];
  let at = 0;
  for (const m of text.matchAll(WORD)) {
    const word = m[0];
    const from = m.index;
    if (IS_UNSPACED.test(word)) {
      const letters = word.match(/\P{M}\p{M}*/gu) ?? [word];
      let i = from;
      for (const [n, letter] of letters.entries()) {
        const pair = letter + (letters[n + 1] ?? "");
        if (n === 0 || n < letters.length - 1) out.push({ key: fold(pair), at, parts: 1, from: i, to: i + pair.length });
        if (single && letters.length > 1) out.push({ key: fold(letter), at, parts: 1, from: i, to: i + letter.length });
        i += letter.length;
        at++;
      }
      continue;
    }
    // Most words have one part, and only a capital inside, an underscore or a digit can change that.
    const parts = /[a-z\p{Ll}]\p{Lu}|\p{Lu}{2}\p{Ll}|_|\p{N}/u.test(word) ? [...word.matchAll(PART)] : [];
    const whole = word.replace(/_/g, "").replace(/^(\p{Lu}{2,})s$/u, "$1"); // APIs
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
  /** in quotation marks: nothing without these very words is an answer */
  exact: RegExp | null;
}

const list = (s: string) => new Set(s.split(" "));
/** Words of a question that say nothing about its answer. */
const EMPTY = list("a about after again all also am an and any are aren as at be because been before being but by can could couldn d did didn do does doesn doing don done else ever for from had hadn has hasn have haven having he her here him his how i if in instead into is isn it its just ll m may me might more most much must my no not now of on once one only or other our out over please re s shall she should shouldn so some still t tell than that the their them then there these they this those to too until up us ve very was wasn we were weren what when where whether which while who whom whose why will with won would wouldn yes yet you your yours");
/** The same for languages that are written without spaces. */
const EMPTY_UNSPACED = list("为什么 怎么 怎么样 什么 我们 你们 他们 我 你 的 了 吗 呢 吧 是 在 有 和 都 就 也 要 会 能 可以 这个 那个 哪个 哪里 谁 为 把 被 给 なぜ どうして どう どこ いつ だれ 何 私 たち です ます でし まし た て に を は が の と も で か ない なかっ し する さ れ こと もの これ それ あれ この その あの 왜 어떻게 무엇 우리 언제 어디");
/** Words that the question uses for what the answer may call something else: a little is better than nothing. */
const LIGHT = list("add agree ask change choose decide drop fix get give go handle keep know make mean move pick put remove say see set start stop switch take talk think try use want work way thing reason time");
const LIGHT_KEYS = new Set([...LIGHT].map(stem));

const sequence = (text: string) => {
  const all = words(text);
  const end = all.reduce((n, w) => Math.max(n, w.at + w.parts), 0);
  // Its smallest parts, one after the other.
  return Array.from({ length: end }, (_, at) => all.filter((w) => w.at === at).sort((a, b) => a.parts - b.parts)[0]?.key).filter((k): k is string => !!k);
};

/** For a pattern that looks for it as it stands. */
const literal = (s: string) => s.replace(/[$()*+./?[\\\]^{|}]/g, "\\$&");
const SEGMENTS = new Intl.Segmenter(undefined, { granularity: "word" });
const LETTER = "[\\p{L}\\p{N}_]";
/** A phrase as it was typed. Only capitals and how wide a space is make no difference, and it is never a part of a longer word. */
function asTyped(phrase: string): RegExp | null {
  const ends = (c: string) => new RegExp(LETTER, "u").test(c) && !IS_UNSPACED.test(c);
  const text = phrase.split(/\s+/).map((w) => literal(w).replace(/['’]/g, "['’]")).join("\\s+");
  return text ? new RegExp(`${ends([...phrase][0]) ? `(?<!${LETTER})` : ""}${text}${ends([...phrase].at(-1)!) ? `(?!${LETTER})` : ""}`, "giu") : null;
}

/** What a question asks for. Empty when it only holds words that everybody uses all the time. */
export function readQuestion(question: string): Term[] {
  const terms: Term[] = [];
  const add = (t: Term) => {
    if (t.forms[0].length && !terms.some((x) => x.forms[0].join(" ") === t.forms[0].join(" ") && !x.exact === !t.exact)) terms.push(t);
  };
  const single: string[] = [];
  const rest = question.replace(/"([^"]+)"|“([^”]+)”|«([^»]+)»/g, (_, a?: string, b?: string, c?: string) => {
    const phrase = (a ?? b ?? c ?? "").trim();
    add({ forms: [sequence(phrase)], weight: 1.5, exact: asTyped(phrase) });
    return " ";
  });
  const loose = rest.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/['’](?:s|re|ve|ll|d|m|t)$/i, "")).filter(Boolean);
  for (const [i, word] of loose.entries()) {
    const unspaced = word.match(WORD)?.filter((w) => IS_UNSPACED.test(w)) ?? [];
    if (unspaced.length) {
      // No spaces to tell the words by, so the words that Node knows of the language.
      for (const w of word.match(WORD)!) {
        if (!IS_UNSPACED.test(w)) {
          add({ forms: [sequence(w)], weight: 1.6, exact: null });
          continue;
        }
        for (const { segment } of SEGMENTS.segment(w)) {
          if (EMPTY_UNSPACED.has(segment)) continue;
          if ([...segment].length === 1) single.push(segment);
          else add({ forms: [sequence(segment)], weight: 1, exact: null });
        }
      }
      continue;
    }
    const parts = sequence(word);
    const whole = stem(fold(word));
    if (EMPTY.has(fold(word).split(/['’]/)[0]) || !parts.length) continue;
    const isName = parts.length > 1 || /\d/.test(word) || (i > 0 && /\p{Lu}/u.test(word));
    const last = word.split(/[/\\]/).at(-1)!;
    const forms = [parts, ...(parts.length > 1 && /^[\p{L}\p{N}_]+$/u.test(word) ? [[stem(fold(word.replace(/_/g, "")))]] : []), ...(last !== word && last ? [sequence(last)] : [])];
    add({ forms, weight: isName ? 1.6 : LIGHT_KEYS.has(whole) ? 0.5 : 1, exact: null });
  }
  // One letter is a word there, and says little next to a longer one.
  if (!terms.length) for (const s of single) add({ forms: [[fold(s)]], weight: 1, exact: null });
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
  const find = new RegExp([...starts].map(literal).join("|") || "$^", "u");
  return (text) => find.test(fold(text));
}

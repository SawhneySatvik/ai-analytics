// What counts as an instruction, and when two of them are the same one. All of it is a
// rule that can be said in a sentence: the same words in the same order, once capitals,
// punctuation, a plural s and words such as "please" are put aside. So it misses some
// that a person would put together, and that is better than joining two that differ.

import { fold } from "../ask/words";

/** Longer than this, a message is taken for something that was pasted. */
export const PASTED = 1500;
/** A message this long that comes again word for word was not typed again either. */
export const TEMPLATE = 200;
const LONGEST = 200;

export interface Instruction {
  /** as it was typed, in one line */
  text: string;
  /** the same for two that say the same */
  key: string;
}

const set = (s: string) => new Set(s.split(" "));
/** Put aside wherever they stand. */
const POLITE = set("please pls kindly the a an btw thanks thx");
/** Put aside too, but not after a "not", where they change what it means: "don't push now". */
const FILLERS = set("just always again also now really actually simply here");
/** Put aside at the start. */
const OPENERS = /^(?:(?:ok|okay|so|and|then|but|hey|hi|hello|yes|yeah|yep|no|nope|well|oh|ah|also|please|now)\b[,.!:;\s-]*(?=\S))+/;
/** Ways to ask for something. What comes after is the instruction. */
const ASKING = /^(?:(?:can|could|would|will) you(?: please)?|i(?:'d| would)? (?:want|like|need) you to|you (?:should|must|need to|have to)|we (?:should|must|need to|have to)|(?:make|be) sure to|remember to|(?:do not|don't|dont|never) forget to|let's|lets) /;
const NOT = /\b(?:do not|don't|dont|must not|mustn't|should not|shouldn't|never)\b/g;

/** Only ever a reply or a way to go on. */
const REPLIES = set("yes yeah yep yup no nope ok okay sure fine right correct good great perfect nice cool awesome amazing excellent looks look lgtm done go on ahead proceed continue carry keep going next do it that this all both everything try again retry please now thanks thank you so much stop wait start first second third one two three option a b c and then with same resume what is as well work working works");
/** Points at something that is in front of the agent at that moment, and means nothing in a file. */
const POINTS = /\b(?:this|these|those|above|below|attached|following|screenshots?|image)\b(?! (?:project|repo|repository|codebase|code base|app|site|branch|folder|directory|package)s?\b)/;
/** Tells something, or asks for an answer. */
const TELLS = /^(?:i|i'm|i've|i'd|im|ive|it|its|it's|this|that|that's|thats|these|those|there|there's|he|she|they|the|a|an|my|our|your|you|what|what's|why|how|where|who|which|is|are|was|were|does|did|has|have|should|am)\b/;
const RULES = /\b(?:must|should|always|never|needs? to|has to|have to)\b/;
/** A line that no person types: code, a log, a list of changes. */
const PRINTED = /^\s*(?:[>$%]|at |\d{4}-\d\d-\d\d|\d\d:\d\d|[[{}<|]|\/\/|#|diff |@@|[+-]{3} |\/[a-z])|[{};]\s*$|=>|\(\);/;

/** Signs around a word that say nothing. What can be a part of a name stays: .env, --force, C++, #7. */
const trimmed = (word: string) => word.replace(/^["'`“”‘’«»<>()[\]{}*_,;:!?…。、，；：！？]+|["'`“”‘’«»<>()[\]{}*_.,;:!?…。、，；：！？]+$/gu, "");
/** One test, two tests. */
const single = (word: string) => (/^[a-z]{4,}$/.test(word) && /[^siu]s$/.test(word) && word !== "https" ? word.slice(0, -1) : word);

/** The words that make an instruction what it is, in their order. */
export function keyOf(sentence: string): string {
  let s = fold(sentence).replace(/[‘’´`]/g, (c) => (c === "`" ? " " : "'")).replace(/\s+/g, " ").trim();
  s = s.replace(/^(?:[-*•–—]|\d+[.)])\s+/, "").replace(OPENERS, "");
  for (let before = ""; before !== s; ) {
    before = s;
    s = s.replace(ASKING, "").replace(OPENERS, "");
  }
  const out: string[] = [];
  for (const raw of s.replace(NOT, " not ").replace(/[,;、，；](?!\d)/g, " ").split(/\s+/)) {
    const word = trimmed(raw);
    if (!word || POLITE.has(word) || (FILLERS.has(word) && !out.includes("not"))) continue;
    out.push(single(word));
  }
  return out.join(" ");
}

/** Says something on its own: two words that are more than a reply. */
function isInstruction(text: string, key: string): boolean {
  const keys = key.split(" ").filter((k) => k !== "it" && k !== "them");
  if (keys.length < 2 || keys.length > 30 || !keys.some((k) => /\p{L}{2}/u.test(k)) || keys.every((k) => REPLIES.has(k))) return false;
  const plain = fold(text).replace(/[‘’´]/g, "'").trim().replace(OPENERS, "");
  const asked = plain.replace(ASKING, "");
  if (asked === plain && (/\?\s*$/.test(text) || (TELLS.test(plain) && !RULES.test(plain)))) return false;
  return !POINTS.test(asked);
}

/** A text in sentences, lines and points of a list. */
const sentences = (text: string) => text.split(/\n|(?<=[.!?;])\s+|(?<=[。！？；])/).map((s) => s.replace(/^\s*(?:[-*•–—]|\d+[.)])\s+/, "").trim());

/** The instructions in a message that a person typed. Empty for a command, and for what was pasted. */
export function instructionsIn(message: string): Instruction[] {
  if (/^\s*\//.test(message)) return []; // /review, or the path of a file
  const typed = message
    .replace(/<([a-z_-]+)(?:\s[^>]*)?>[\s\S]*?<\/\1>/g, "\n")
    .replace(/```[\s\S]*?(?:```|$)/g, "\n")
    .replace(/\[(?:Pasted|Image|removed:)[^\]\n]*\]/gi, "\u0000");
  const out: Instruction[] = [];
  for (const line of typed.split("\n")) {
    if (PRINTED.test(line)) continue;
    for (const text of sentences(line)) {
      if (!text || text.length > LONGEST || text.includes("\u0000")) continue;
      const key = keyOf(text);
      if (isInstruction(text, key)) out.push({ text: text.replace(/\s+/g, " "), key });
    }
  }
  return out;
}

/** An instruction as a line for a file: the person's words, without the politeness around them. */
export function asLine(text: string): string {
  let s = text.trim();
  for (let before = ""; before !== s; ) {
    before = s;
    s = s.replace(/^(?:(?:ok|okay|so|and|then|hey|hi|yes|well|also|please|pls|now|just)\b[,.!:;\s-]*(?=\S))/i, "").replace(/^(?:can|could|would|will) you (?:please )?/i, "");
  }
  s = s.replace(/[,\s]*\b(?:please|pls|thanks|thank you|thx)\b[\s.!?]*$/i, "").replace(/[\s.!?。！？]+$/u, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const TURNS = new Set(["not", "no", "stop", "avoid", "without", "instead", "than", "except", "unless"]);
/** Whether a sentence of a file holds an instruction: all its words in a row, and no "not" in front. */
export function holds(sentence: string, key: string): boolean {
  const all = sentence.split(" ");
  const want = key.split(" ");
  for (let i = 0; i + want.length <= all.length; i++) {
    if (want.every((w, n) => all[i + n] === w) && !(i > 0 && (TURNS.has(all[i - 1]) || (all[i - 1] === "of" && TURNS.has(all[i - 2] ?? ""))))) return true;
  }
  return false;
}

/** The sentences of a file of instructions, for `holds`. */
export const sentencesOf = (file: string): { text: string; key: string }[] =>
  file
    .replace(/```[\s\S]*?(?:```|$)/g, "\n")
    .split("\n")
    .flatMap((l) => sentences(l.replace(/^\s*[>#]+\s*/, "")))
    .filter(Boolean)
    .map((text) => ({ text: text.replace(/\s+/g, " "), key: keyOf(text) }));

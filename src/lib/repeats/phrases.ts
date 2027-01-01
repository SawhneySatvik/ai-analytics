// What counts as an instruction, and when two of them are the same one. All of it is a
// rule that can be said in a sentence: the same words in the same order, once capitals,
// punctuation and words such as "please" are put aside. So it misses some that a person
// would put together, and that is better than joining two that differ.

import { UNSPACED } from "../ask/words";

/** Longer than this, a message is taken for something that was pasted. */
export const PASTED = 1500;
/** From this length on, a message that is mostly in another one too was not typed again either. */
const TEMPLATE = 200;
const LONGEST = 200;

export interface Instruction {
  /** as it was typed, in one line */
  text: string;
  /** the same for two that say the same */
  key: string;
}

const set = (s: string) => new Set(s.split(" "));
/** Put aside wherever they stand. */
const POLITE = set("please pls kindly btw thanks thx");
const ARTICLES = set("the a an");
/** Put aside too, but not after a "not", where they change what it means: "don't push now". Never "just", which can mean "only". */
const FILLERS = set("always again also now really actually simply here");
/** Put aside at the start. Some of them only before a comma: "no, use tabs", but not "no tabs", and never "well-tested". */
const OPENERS = /^(?:(?:(?:ok|okay|so|and|then|but|hey|hi|hello|yes|yeah|yep|oh|ah|also|please|now)(?:[,.!:;]+\s*|\s+(?:[-–—]+\s+)?)|(?:no|nope|well)[,.!:;]+\s+)(?=\S))+/i;
/** Ways to ask for something. What comes after is the instruction. */
const ASKING = /^(?:(?:can|could) you(?: please)?|would you please|i(?:'d| would)? (?:want|like|need) you to|you (?:should|must|need to|have to)|we (?:should|must|need to|have to)|(?:make|be) sure to|remember to|(?:do not|don't|dont|never) forget to|let's|lets) /i;
const UNWANTED = /^i (?:do not|don't|dont) want you to /i;
/** All of them forbid. */
const NOT = /\b(?:do not|don't|dont|must not|mustn't|should not|shouldn't|never)\b/gi;

/** Only ever a reply or a way to go on. */
const REPLIES = set("yes yeah yep yup no nope ok okay sure fine right correct good great perfect nice cool awesome amazing excellent looks look lgtm done go on ahead proceed continue carry keep going next do it that this all both everything try again retry please now thanks thank you so much stop wait start first second third one two three option a b c and then with same resume what is as well work working works");
const REPLY = /^(?:(?:sounds?|looks?) (?:good|great|fine|right)|continue (?:from )?where (?:you|we) (?:left|stopped)(?: off)?|(?:go|continue|proceed)(?: ahead)? with (?:the|your|this|that) (?:plan|suggestion|recommendation|idea)|(?:good|great|nice) (?:job|work|idea|point|catch)|well done|never ?mind|no worries|my bad|got it)\b[\s\S]{0,12}$/i;
/** The same in some other languages: only the commonest, so a few get through. */
const REPLIES_ELSEWHERE = set("好 好的 好吧 行 可以 是 是的 对 对的 继续 继续吧 请继续 谢谢 没问题 没错 开始 开始吧 はい いいえ ええ お願いします 続けて 続けてください 続き ありがとう ありがとうございます いいね 了解 네 예 응 계속 계속해 계속해줘 계속해주세요 좋아 좋아요 고마워 감사합니다 sí si vale bien perfecto gracias claro dale sigue continúa continua continúe adelante listo oui non continue vas-y parfait merci d'accord super ja nein weiter weitermachen mach danke genau passt gut perfekt bitte да нет продолжай продолжайте продолжить давай спасибо хорошо отлично sim não obrigado obrigada perfeito certo");
/** Points at something that is in front of the agent at that moment, and means nothing in a file. */
const POINTS = /\b(?:this|these|those|attached)\b(?! (?:project|repo|repository|codebase|code base|app|site|branch|folder|directory|package)s?\b)|\bthe following\b|\b(?:above|below)\b(?! \d)|\b(?:the|my|last) (?:screenshots?|image)\b/;
/** Tells something, or asks for an answer. */
const TELLS = /^(?:i|i'm|i've|i'd|im|ive|it|its|it's|this|that|that's|thats|these|those|there|there's|he|she|they|the|a|an|my|our|your|you|what|what's|why|how|where|who|which|is|are|was|were|does|did|has|have|should|would|will|am)\b/;
const RULES = /\b(?:must|should|always|never|needs? to|has to|have to)\b/;
/** A line that no person types: code, a log, a list of changes. */
const PRINTED = /^\s*(?:\w*(?:[Ee]rror|ERROR|Exception|[Ww]arning|WARN|INFO|DEBUG)\b[\]:]|[>$%]|at \S.*(?:\(|:\d)|\d{4}-\d\d-\d\d|\d\d:\d\d|[[{}<|]|\/\/|#|diff |@@|[+-]{3} |\/[a-z])|[{};]\s*$|=>|\(\);/;

const BETWEEN = new RegExp(`(?<=[${UNSPACED}])(?=[\\p{Script=Latin}\\p{N}])|(?<=[\\p{Script=Latin}\\p{N}])(?=[${UNSPACED}])`, "gu");
const IN_UNSPACED = new RegExp(`[${UNSPACED}]`, "gu");
/** Two words in a script without spaces have about this many letters. */
const LETTERS = 4;

const lower = (s: string) => s.normalize("NFC").toLowerCase();
const ENDS = /[,;:!?….。，、；：！？]/u;
const QUOTES = /["'“”‘’«»]/u;
/**
 * A word without the punctuation and quotation marks around it. Signs that can be a part
 * of a name stay: .env, _id, --force, C++, dist/*, !=. A word that is nothing but signs
 * stays whole, or "use — and not -" would be the same as its opposite.
 */
function trimmed(word: string): string {
  let [from, to] = [0, word.length];
  const last = () => word[to - 1];
  const close = word.indexOf(")");
  while (from < to && (QUOTES.test(word[from]) || (word[from] === "(" && close !== from + 1))) from++;
  const open = word.indexOf("(", from);
  while (to > from && (ENDS.test(last()) || QUOTES.test(last()) || (last() === ")" && (open < 0 || open >= to - 1)))) to--;
  return from < to ? word.slice(from, to) : word;
}

/** The words that make an instruction what it is, in their order. */
export function keyOf(sentence: string): string {
  let s = sentence.normalize("NFC").replace(/[‘’´]/g, "'").replace(/`/g, "").replace(/\s+/g, " ").trim();
  s = s.replace(/^(?:[-*•–—]|\d+[.)])\s+/, "").replace(/(^|[\s(])(\*\*?)([^\s*](?:[^*]*[^\s*])?)\2(?=[\s,.;:!?)]|$)/g, "$1$3").replace(OPENERS, "");
  for (let before = ""; before !== s; ) {
    before = s;
    s = s.replace(UNWANTED, "do not ").replace(ASKING, "").replace(OPENERS, "");
  }
  // A comma with no space after it still parts two words, and in French a ! stands alone.
  const all = s.replace(/ !+$/, "").replace(/(?<=[\p{L}\p{N}"')\]])[,;、，；。！？](?=\p{L})/gu, " ").replace(BETWEEN, " ").replace(NOT, "not").split(" ");
  const out: string[] = [];
  let not = false;
  for (const [i, raw] of all.entries()) {
    const bare = trimmed(raw);
    const word = lower(bare);
    if (!word) continue;
    // "Plan A, not B" has an A that is no article.
    const isArticle = ARTICLES.has(word) && raw === bare && i < all.length - 1 && (i === 0 || bare === word);
    if (isArticle || POLITE.has(word) || (FILLERS.has(word) && !not)) continue;
    not ||= word === "not";
    out.push(word);
  }
  return out.join(" ");
}

/** Says something on its own: two words that are more than a reply. */
function isInstruction(text: string, key: string): boolean {
  const keys = key.split(" ").filter((k) => k !== "it" && k !== "them");
  const long = (key.match(IN_UNSPACED)?.length ?? 0) >= LETTERS;
  if ((keys.length < 2 && !long) || keys.length > 30 || !(long || keys.some((k) => /\p{L}{2}/u.test(k)))) return false;
  if (keys.every((k) => REPLIES.has(k) || REPLIES_ELSEWHERE.has(k) || /^\d+$/.test(k))) return false;
  const plain = lower(text).replace(/[‘’´]/g, "'").trim().replace(OPENERS, "");
  if (REPLY.test(plain)) return false;
  const asked = plain.replace(UNWANTED, "do not ").replace(ASKING, "");
  if (asked === plain && (/[?？؟]\s*$/.test(text) || (TELLS.test(plain) && !RULES.test(plain)))) return false;
  return !POINTS.test(asked);
}

/** A text in sentences, lines and points of a list. */
const sentences = (text: string) => text.split(/\n|(?<=[.!?;])\s+|(?<=[。！？；])/).map((s) => s.replace(/^\s*(?:[-*•–—]|\d+[.)])\s+/, "").trim());

/** What a person typed of a message. Codex in an editor puts the open files in front of it. */
export const typedPart = (message: string): string => (/^# Context from my IDE setup:/.test(message) ? (/^## My request[^\n]*\n([\s\S]*)/m.exec(message)?.[1].trim() ?? "") : message);

/** The instructions in a message that a person typed. Empty for a command, and for what was pasted. */
export function instructionsIn(message: string): Instruction[] {
  if (/^\s*\//.test(message)) return []; // /review, or the path of a file
  const typed = typedPart(message)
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

/**
 * Which of these messages were pasted: the very long ones, and long ones that are in
 * another one too, word for word or with three of their sentences. A template with one
 * part that changes is found by the rest of it.
 */
export function pastedAmong(messages: readonly string[]): Set<number> {
  const out = new Set<number>();
  const long = messages.flatMap((text, i) => (text.length > PASTED ? (out.add(i), []) : text.length > TEMPLATE ? [{ i, text, keys: [...new Set(instructionsIn(text).map((x) => x.key))] }] : []));
  const seen = new Map<string, number>();
  const count = (k: string) => seen.set(k, (seen.get(k) ?? 0) + 1);
  for (const m of long) [`=${m.text}`, ...m.keys].forEach(count);
  for (const m of long) if (seen.get(`=${m.text}`)! > 1 || m.keys.filter((k) => seen.get(k)! > 1).length >= 3) out.add(m.i);
  return out;
}

/** An instruction as a line for a file: the person's words, without the politeness around them. */
export function asLine(text: string): string {
  let s = text.trim();
  for (let before = ""; before !== s; ) {
    before = s;
    s = s.replace(/[‘’´]/g, "'").replace(OPENERS, "").replace(/^i (?:do not|don't|dont) want you to (?=\S)/i, "Don't ").replace(/^(?:(?:can|could) you(?: please)?|would you please|i(?:'d| would)? (?:want|like|need) you to|let's|lets) (?=\S)/i, "");
  }
  s = s.replace(/[,\s]*\b(?:please|pls|thanks|thank you|thx)\b[\s.!?]*$/i, "").replace(/[\s.!?。！？]+$/u, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface Sentence {
  text: string;
  key: string;
  /** the heading or the line with a colon that it stands under, as it is written */
  under: string | null;
}

/** Whether a sentence of a file has all the words of an instruction in a row. */
export const holds = (s: Sentence, key: string): boolean => ` ${s.key} `.includes(` ${key} `);

/** Above a list of what not to do, a line says the opposite of its words. */
const AGAINST = /\b(?:don't|do not|not|no|never|avoid|stop|without|wrong|bad|forbidden|instead|deprecated|old|used to|before|unless|except|only|if|when)\b/i;
/** Whether it is that instruction and nothing else. */
export const says = (s: Sentence, key: string): boolean => s.key === key && !AGAINST.test((s.under ?? "").replace(/[‘’´]/g, "'"));

/** Longer than this is no sentence, and looking through it takes time. */
const SENTENCE = 1000;
/** The sentences of a file of instructions. Comments are left out, as agents leave them out. */
export function sentencesOf(file: string): Sentence[] {
  const out: Sentence[] = [];
  let [heading, lead]: (string | null)[] = [null, null];
  for (const line of file.replace(/```[\s\S]*?(?:```|$)|<!--[\s\S]*?(?:-->|$)/g, "\n").split("\n")) {
    if (line.length > SENTENCE || !line.trim()) continue;
    const isPoint = /^\s*(?:[-*•–—]|\d+[.)])\s/.test(line);
    const title = /^\s*#+\s*(.*)/.exec(line)?.[1].trim();
    if (title !== undefined) [heading, lead] = [title || null, null];
    else if (!isPoint) lead = null;
    for (const text of sentences(title ?? line.replace(/^\s*>+\s*/, ""))) if (text) out.push({ text: text.replace(/\s+/g, " "), key: keyOf(text), under: title === undefined ? (lead ?? heading) : null });
    if (/[:：]\s*$/.test(line) && title === undefined) lead = line.trim();
  }
  return out;
}

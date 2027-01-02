// Takes secrets out of text before it leaves this machine. Known formats first, then
// names that say what follows, then anything long and random enough to be a key. It
// removes too much rather than too little, and still cannot catch everything: a
// password that looks like a word is a word.

export interface Cleaned {
  text: string;
  removed: number;
}

const mark = (what: string) => `[removed: ${what}]`;
const MARK = /\[removed: [^\]\n]{1,40}\]/g;

type Rule = [what: string, find: RegExp, put?: (...m: string[]) => string];

// Tokens that say what they are.
const KNOWN: Rule[] = [
  ["private key", /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/g],
  ["Anthropic key", /\bsk-ant-[\w-]{8,}/g],
  ["OpenAI key", /\bsk-(?:proj|svcacct|admin|None)-[\w-]{8,}/g],
  ["OpenRouter key", /\bsk-or-[\w-]{8,}/g],
  ["key", /\bsk-[A-Za-z0-9_-]{16,}/g],
  ["xAI key", /\bxai-[A-Za-z0-9]{16,}/g],
  ["GitHub token", /\b(?:gh[oprsu]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,})/g],
  ["GitLab token", /\bgl(?:pat|ptt|dt|rt|cbt|agent|oas|soat|ft|imt)-[\w-]{16,}/g],
  ["AWS key", /\b(?:AKIA|ASIA|ABIA|ACCA|AGPA|AIDA|AROA)[A-Z0-9]{12,}\b/g],
  ["Google key", /\bAIza[\w-]{30,}/g],
  ["Google token", /\bya29\.[\w-]{16,}/g],
  ["Google secret", /\bGOCSPX-[\w-]{16,}/g],
  ["Slack token", /\bxox[a-z]-[\w-]{10,}|\bxapp-[\w-]{10,}/g],
  ["Slack webhook", /https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/[\w/-]+/g],
  ["Discord webhook", /https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/[\w/-]+/g],
  ["Stripe key", /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}|\bwhsec_[A-Za-z0-9+/=]{16,}/g],
  ["npm token", /\bnpm_[A-Za-z0-9]{20,}/g],
  ["PyPI token", /\bpypi-[\w-]{16,}/g],
  ["Hugging Face token", /\bhf_[A-Za-z0-9]{16,}/g],
  ["SendGrid key", /\bSG\.[\w-]{12,}\.[\w-]{12,}/g],
  ["Vercel token", /\bvc[a-z]_[A-Za-z0-9]{16,}/g],
  ["Supabase key", /\bsb(?:p|_secret|_publishable)_[A-Za-z0-9_-]{16,}/g],
  ["Shopify token", /\bshp(?:at|ca|pa|ss)_[A-Fa-f0-9]{16,}/g],
  ["DigitalOcean token", /\bdo[opr]_v1_[a-f0-9]{16,}/g],
  ["Telegram token", /\b\d{8,10}:AA[\w-]{30,}/g],
  ["Databricks token", /\bdapi[a-f0-9]{24,}/g],
  ["Linear key", /\blin_(?:api|oauth)_[A-Za-z0-9]{16,}/g],
  ["Notion token", /\b(?:ntn|secret)_[A-Za-z0-9]{32,}/g],
  ["age key", /\bAGE-SECRET-KEY-1[A-Z0-9]{20,}/g],
  ["signed token", /\bey[A-Za-z0-9_-]{8,}\.ey[A-Za-z0-9_-]{8,}(?:\.[\w-]*)?/g],
  // user:password@host, in any address
  ["password", /\b([a-z][a-z0-9+.-]{1,20}:\/\/)([^\s/:@"'`<>]*):([^\s/@"'`<>]+)@/gi, (_, scheme) => `${scheme}${mark("password")}@`],
  ["token", /\b([a-z][a-z0-9+.-]{1,20}:\/\/)([^\s/:@"'`<>]{16,})@/gi, (_, scheme) => `${scheme}${mark("token")}@`],
  ["login", /\b((?:proxy-)?authorization["']?\s*[:=]\s*["']?(?:(?:bearer|basic|token|digest|apikey)\s+)?)(?!\[removed|(?:bearer|basic|token|digest|apikey)\s)[^\s"',;]{6,}/gi, (_, head) => `${head}${mark("login")}`],
  ["login", /\b(bearer\s+)(?!\[removed)(?=[^\s"']*\d)[\w.~+/=-]{12,}/gi, (_, head) => `${head}${mark("login")}`],
  ["cookie", /\b((?:set-)?cookie["']?\s*[:=]\s*["']?)(?!\[removed)[^\r\n"']*=[^\r\n"']*/gi, (_, head) => `${head}${mark("cookie")}`],
  // curl -u name:password
  ["password", /(\s(?:-u|--user|--proxy-user)[ =]["']?)([^\s:"']+):([^\s"']+)/g, (_, head) => `${head}${mark("password")}`],
];

const SECRET_WORD = "(?:pass(?:word|wd|phrase|code)?|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|encryption[_-]?key|signing[_-]?key|master[_-]?key|service[_-]?role(?:[_-]?key)?|credential|auth|dsn|connection[_-]?string|salt|otp|pin|cvv|session[_-]?id|webhook[_-]?url)";
/** A name such as DB_PASSWORD, apiKey or client-secret. */
const SECRET_NAME = `[\\w.-]{0,60}${SECRET_WORD}s?[\\w-]{0,40}`; // bounded, or a long run of such words takes forever

const NOT_SECRET = /^(?:true|false|null|undefined|none|nil|yes|no|on|off|string|number|boolean|required|optional|\*+|x+|\.+|<[^>]*>|\$\{?[\w.]+\}?|\$\([^)]*\)|process\.env[\w.]*|import\.meta\.env[\w.]*|os\.environ.*|env\(.*|your[-_ ]?.*|changeme|example|\[removed.*)$/i;
const looksEmpty = (v: string) => v.length < 4 || NOT_SECRET.test(v);

/**
 * Whether a name such as DB_PASSWORD or clientSecret says that its value is secret.
 * The short words have to stand alone: "author", "shipping" and "tokenizer" hold one.
 */
function saysSecret(name: string): boolean {
  const words = name.replace(/([a-z\d])([A-Z])/g, "$1_$2").replace(/[.-]/g, "_");
  return new RegExp(`(?:^|_)${SECRET_WORD}s?(?:_|$)`, "i").test(words) || /passw(?:or)?d|passphrase|secret|credential|apikey|(?:auth|access|refresh|api|bearer|id|session)token/i.test(name);
}

/** Names whose value is worth nothing to anybody, so that a normal line of settings stays readable. */
const HARMLESS = /^(?:NODE_ENV|TZ|LANG|LC_\w+|TERM|SHELL|HOME|PATH|PWD|CI|DEBUG|PORT|HOST|NO_COLOR|FORCE_COLOR|EDITOR|USER)$/;

/** Bits of randomness per character. English is near 4 only over long texts; a key gets there in 32. */
function entropy(s: string): number {
  const n = new Map<string, number>();
  for (const c of s) n.set(c, (n.get(c) ?? 0) + 1);
  let bits = 0;
  for (const k of n.values()) bits -= (k / s.length) * Math.log2(k / s.length);
  return bits;
}

function isRandom(s: string): boolean {
  if (/^[0-9a-f]+$/i.test(s)) return s.length >= 48; // a commit has 40
  const kinds = [/[a-z]/, /[A-Z]/, /\d/].filter((k) => k.test(s)).length;
  return kinds === 3 && entropy(s) >= 4;
}

function removeNamed(text: string): string {
  return (
    text
      // NAME=value alone on a line, as in a .env file: the value goes whatever the name is
      .replace(/^([ \t]*(?:\d+[ \t→:|-]+)?(?:[+-][ \t]?)?(?:export[ \t]+|set[ \t]+)?)([A-Z][A-Z0-9_]{1,60})([ \t]*=[ \t]*)(?!=)("[^"\n]*"|'[^'\n]*'|[^\s"'#][^\s#]*)([ \t]*(?:#.*)?)$/gm, (all, lead: string, name: string, eq: string, value: string, rest: string) =>
        HARMLESS.test(name) || looksEmpty(value.replace(/^["']|["']$/g, "")) ? all : `${lead}${name}${eq}${mark("value")}${rest}`,
      )
      // password: value, "apiKey": "value", TOKEN=value
      .replace(new RegExp(`(?<![\\w-])((?:\\\\*["'\`])?)(${SECRET_NAME})\\1(\\s*(?:=>|:=|=|:)\\s*)(\\\\*"[^"\\n]*"?|\\\\*'[^'\\n]*'?|\`[^\`\\n]*\`?|[^\\s"'\`,;&|<>(){}]+)`, "gi"), (all, q: string, name: string, eq: string, value: string, at: number, whole: string) => {
        // The quotes may be escaped, in JSON inside JSON, and the last one may have been cut off.
        const bare = value.replace(/^\\*["'`]|\\*["'`]$/g, "");
        if (!saysSecret(name) || (/token/i.test(name) && /^[\d.,_]+[km]?$/i.test(bare))) return all; // max_tokens: 4096
        // In prose and in types, "token: string" and "auth: the login page" are not secrets.
        const quoted = value !== bare;
        if (!quoted && whole[at + all.length] === "(" && /^[A-Za-z_$][\w$.]*$/.test(bare)) return all; // password: z.string()
        if (looksEmpty(bare) || (!quoted && !/[=:]$/.test(eq.trim())) || (!quoted && eq.includes(":") && /^[a-z]+$|^[A-Z][a-z]+$/.test(bare)) || /\s/.test(bare.trim()) === true && !/\d/.test(bare)) return all;
        return `${q}${name}${q}${eq}${mark("value")}`;
      })
      // --token value, --password=value
      .replace(new RegExp(`(\\s--?${SECRET_NAME}[ =])("[^"\\n]*"|'[^'\\n]*'|[^\\s"'-][^\\s"']*)`, "gi"), (all, flag: string, value: string) => (looksEmpty(value.replace(/^["']|["']$/g, "")) ? all : `${flag}${mark("value")}`))
      // ?access_token=value in an address
      .replace(/([?&](?:[\w-]*(?:token|key|secret|password|signature|sig|code|auth)[\w-]*)=)(?!\[removed)([^\s&"'<>#]{6,})/gi, (_, head: string) => `${head}${mark("value")}`)
      // "the password is hunter2!"
      .replace(new RegExp(`\\b(${SECRET_WORD})(\\s+(?:is|was|=)\\s+)(["'\`]?)([^\\s"'\`,;]*[\\d!@#$%^&*][^\\s"'\`,;]*)\\3`, "gi"), (all, name: string, is: string, q: string, value: string) => (looksEmpty(value) || value.length < 6 ? all : `${name}${is}${q}${mark("value")}${q}`))
  );
}

/** A private key whose first lines were cut off: what stands before its last line. */
function removeKeyEnds(text: string): string {
  const parts = text.split(/(-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----)/);
  for (let i = 1; i < parts.length; i += 2) {
    const lines = parts[i - 1].split(/(\\n|\r?\n)/); // lines and the breaks between them
    let n = lines.length;
    while (n > 0 && /^[A-Za-z0-9+/=]*$/.test(lines[n - 1]) && (n >= lines.length - 2 || !lines[n - 1] || lines[n - 1].length >= 16)) n -= 2;
    parts[i - 1] = lines.slice(0, Math.max(n + 1, 0)).join("");
    parts[i] = mark("private key");
  }
  return parts.join("");
}

/** Long random strings, but not paths, words or commits. */
const removeRandom = (text: string): string => text.replace(/(?<![\w/+.@-])[A-Za-z0-9+/_=-]{32,}/g, (s) => (s.split(/[/_-]/).some((part) => part.replace(/=+$/, "").length >= 24 && isRandom(part.replace(/=+$/, ""))) || (isRandom(s) && !/[/]/.test(s) && !/^[\w]+(?:-[a-z0-9]+)+$/.test(s)) ? mark("random text") : s));

/**
 * `known` are values that are secret on this machine, such as those in the project's
 * own .env files. They go wherever they stand, even when they look like a word.
 */
export function removeSecrets(text: string, known: Iterable<string> = []): Cleaned {
  // Text may hold our own marker already. Only what we take out here is counted.
  const before = text.match(MARK)?.length ?? 0;
  let out = text;
  for (const secret of known) out = out.replaceAll(secret, mark("value from .env"));
  for (const [what, find, put] of KNOWN) out = out.replace(find, (put as never) ?? mark(what));
  out = removeRandom(removeNamed(removeKeyEnds(out)));
  return { text: out, removed: (out.match(MARK)?.length ?? 0) - before };
}

/** Values of this process's own environment whose names call them secret. */
export const secretEnv = (env: Record<string, string | undefined>): string[] =>
  Object.entries(env).flatMap(([name, value]) => (value && value.length >= 8 && new RegExp(`(?:^|_)${SECRET_WORD}(?:$|_)`, "i").test(name) && !looksEmpty(value) && !/^[\/~.]/.test(value) ? [value] : []));

/** Values in a .env file that are worth removing wherever they turn up. */
export function envValues(file: string): string[] {
  const out: string[] = [];
  for (const m of file.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_][\w.]*)[ \t]*=[ \t]*("(?:[^"\\]|\\.)*"|'[^']*'|[^\r\n#]*)/gm)) {
    const value = m[2].trim().replace(/^["']|["']$/g, "").trim();
    const secret = new RegExp(SECRET_WORD, "i").test(m[1]) || /key/i.test(m[1]);
    // "development", 3000 and http://localhost are in half of all text, so a plain setting has to be long to count.
    if (value.length >= (secret ? 6 : 12) && !NOT_SECRET.test(value) && (secret || !/^(?:https?:\/\/(?:localhost|127\.0\.0\.1)|[a-z]+$|[\d.]+$|\/)/i.test(value))) out.push(value);
  }
  return [...new Set(out)].sort((a, b) => b.length - a.length);
}

/**
 * An answer with the question before it, each without secrets. They are cleaned as one
 * text, since "Database password:" is what says that "hunter22" is one.
 */
export function cleanAnswer(question: string, answer: string, clean: (text: string) => string): { question: string; answer: string } {
  const asked = clean(question).trimEnd();
  const both = clean(`${question}\n${answer}`);
  const rest = both.startsWith(asked) ? /^[^\S\n]*(?:\n([\s\S]*))?$/.exec(both.slice(asked.length)) : null;
  return { question: asked, answer: rest ? (rest[1] ?? "") : mark("value") };
}

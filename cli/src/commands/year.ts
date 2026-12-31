// agentmon year: read the logs, show the year, make the cards.

import { access, readFile } from "node:fs/promises";
import { homedir } from "node:os";

import { isTemplate, TEMPLATES, type TemplateId } from "@core/cards";
import { buildTokenYear } from "@core/tokenYear/build";
import { caveats, highlights, reportText, storyGuide } from "@core/tokenYear/report";
import { placeholders, projectNames, readStory, type Story } from "@core/tokenYear/story";
import type { TokenYear } from "@core/tokenYear/types";
import type { Snapshot } from "@core/types";
import { describeOptions, oneOf, parse, UsageError, type Options } from "../args.js";
import { canOpen, openPath, type MadeCard } from "../cards.js";
import { loadSnapshot } from "../data.js";
import { drawCards, readHandle, readPeriod } from "../draw.js";
import { VERSION } from "../meta.js";
import { terminalPicture, wrapText } from "../terminalCard.js";

const OPTIONS: Options = {
  period: { value: "<period>", help: "2026, 2026-12 or last-90d (in January and February: last year)" },
  handle: { value: "<name>", help: "put @name on the cards" },
  template: { value: "<card>", help: "make one card: poster, type, receipt, twist or roast" },
  out: { value: "<folder>", help: "where the cards go (default: token-year-2026 in your home folder)" },
  story: { value: "<file>", help: "captions and a roast written by your agent, as JSON; - reads them from stdin" },
  json: { help: "print the figures as JSON; makes cards only with --out" },
  open: { help: "open the cards afterwards, even when run by an agent" },
  "no-open": { help: "do not open the cards afterwards" },
  help: { short: "h", help: "show this help" },
};

const HELP = `agentmon year: your year with coding agents, as cards to post

Usage
  agentmon year [options]

Options
${describeOptions(OPTIONS)}

Cards
${TEMPLATES.map((t) => `  ${t.id.padEnd(9)}${t.about}`).join("\n")}

Reads ~/.claude, ~/.codex and OpenCode, and draws on this machine. Nothing is
uploaded. Cards hold totals, dates and model names, never project names or prompts.
`;

/** Shown in the home folder's short form, the way a shell would. */
const tilde = (path: string) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

async function loadStory(from: string, year: TokenYear, snap: Snapshot): Promise<Story> {
  let text: string;
  try {
    if (from === "-") {
      const parts: Buffer[] = [];
      for await (const p of process.stdin) parts.push(p as Buffer);
      text = Buffer.concat(parts).toString("utf8");
    } else text = await readFile(from, "utf8");
  } catch {
    throw new UsageError(`--story: ${from} could not be read.`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    throw new UsageError(`--story: that is not JSON (${(e as Error).message}).`);
  }
  const { story, problems } = readStory(value, year, projectNames(snap));
  if (!story) throw new UsageError(`The story was not used:\n${problems.map((p) => `- ${p}`).join("\n")}\nNo cards were made. Fix these and run it again.`);
  return story;
}

/** Why there is nothing to draw, and what to try. */
function nothing(year: TokenYear, snap: Snapshot): string {
  const years = new Set(snap.messages.map((m) => new Date(m.timestamp).getFullYear()).filter(Number.isFinite));
  if (!years.size) return "No Claude Code, Codex or OpenCode history was found on this machine, so there is no year to draw yet.\n";
  const known = [...years].sort();
  return `No activity in ${year.period.label}. The logs on this machine cover ${known.join(", ")}: try --period ${known.at(-1)}.\n`;
}

const NO_PNG = "These are SVG files, because the image renderer is not available here. X and LinkedIn need PNG: open a card in a browser and take a screenshot.";
const isSvg = (cards: MadeCard[]) => cards.some((c) => Object.values(c.files).some((f) => f.endsWith(".svg")));

export async function year(argv: string[]): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(HELP);
    return 0;
  }
  if (args.positionals.length) throw new UsageError(`agentmon year does not take "${args.positionals[0]}". For another year use --period ${/^\d{4}$/.test(args.positionals[0]) ? args.positionals[0] : "2025"}.`);
  const period = readPeriod(args.values.period);
  const handle = readHandle(args.values.handle);
  const template = oneOf("template", args.values.template, TEMPLATES.filter((t) => t.id !== "versus").map((t) => t.id));
  if (args.has("open") && args.has("no-open")) throw new UsageError("Choose --open or --no-open, not both.");
  if (args.values.story && args.values.story !== "-") await access(args.values.story).catch(() => { throw new UsageError(`--story: ${args.values.story} does not exist.`); });

  const tty = !!process.stdout.isTTY && !args.has("json");
  if (tty && process.stderr.isTTY) process.stderr.write("Reading your logs...");
  const snap = await loadSnapshot();
  if (tty && process.stderr.isTTY) process.stderr.write("\r\u001b[K");
  const y = buildTokenYear(snap, period);
  const story = args.values.story ? await loadStory(args.values.story, y, snap) : null;
  const templates: TemplateId[] | undefined = template && isTemplate(template) ? [template] : undefined;
  const options = { templates, handle, words: story?.words };
  const h = highlights(y);

  if (args.has("json")) {
    const made = h && args.values.out ? await drawCards(y, args.values.out, options, story?.summary ?? null) : null;
    process.stdout.write(`${JSON.stringify({ version: 1, agentmon: VERSION, tokenYear: y, placeholders: h ? placeholders(y) : {}, ...(made ? { folder: made.folder, cards: made.cards } : {}) }, null, 2)}\n`);
    return 0;
  }
  if (!h) {
    process.stderr.write(nothing(y, snap));
    return 1;
  }

  const { folder, cards, page } = await drawCards(y, args.values.out, options, story?.summary ?? null);
  if (!cards.length) {
    process.stderr.write("There is no receipt for this period, because none of its models has a public price.\n");
    return 1;
  }
  const opened = !args.has("no-open") && (args.has("open") || tty) && canOpen() && (await openPath(page));
  const images = cards.reduce((n, c) => n + Object.keys(c.files).length, 0);
  const out: string[] = [];

  if (tty) {
    const depth = process.stdout.getColorDepth();
    const paint = (code: string, s: string) => (depth > 1 ? `\u001b[${code}m${s}\u001b[0m` : s);
    const columns = Math.min(process.stdout.columns ?? 80, 100);
    const picture = await terminalPicture(y, columns, depth);
    if (picture) out.push(picture, "");
    out.push(paint("1", h.title), paint("2", h.facts), "");
    if (story?.summary) out.push(...wrapText(story.summary, columns), "");
    const width = Math.max(...h.rows.map((r) => r.label.length)) + 2;
    for (const r of h.rows) {
      const lines = wrapText(`${r.label.padEnd(width - 1, "\u00a0")} ${r.text}${r.detail ? ` (${r.detail.replace(/\.$/, "")})` : ""}`, columns, width);
      // The label and the detail are quieter than the fact between them.
      let loud = r.text.length;
      for (const l of lines) {
        const fact = l.slice(width);
        out.push(paint("2", l.slice(0, width).replace(/\u00a0/g, " ")) + fact.slice(0, loud) + (fact.length > loud ? paint("2", fact.slice(loud)) : ""));
        loud = Math.max(0, loud - fact.length - 1);
      }
    }
    const notes = caveats(y);
    if (notes.length) out.push("", paint("1", "Before you trust the total"), ...notes.flatMap((n) => wrapText(`- ${n}`, columns, 2)));
    out.push("", `${images} images are in ${paint("1", tilde(folder))}`, opened ? "The page showing them is open in your browser." : `Open ${tilde(page)} to see them all.`);
    if (!handle) out.push(paint("2", "Add --handle yourname to put your name on them."));
  } else {
    out.push(reportText(y), "");
    if (story?.summary) out.push(`Summary: ${story.summary}`, "");
    out.push(`Made ${images} images in ${folder}`, `Page showing them all: ${page}${opened ? " (opened)" : ""}`, "");
    for (const c of cards) out.push(`${c.name}: ${c.files.wide}`, `  Post: ${c.post.replace(/\s+/g, " ")}`);
    out.push("Each card is also there as -tall (LinkedIn, Instagram) and -story.");
    if (!story) {
      out.push(
        "",
        "To put your own words on the cards, write a story and run this again. For example:",
        "  npx -y agentmon@latest year --open --story - <<'STORY'",
        '  {"by": "claude", "roast": ["{{streakDays}} days in a row. Even I was tired."]}',
        "  STORY",
        "",
        storyGuide(y),
      );
    }
  }
  if (isSvg(cards)) out.push("", NO_PNG);
  process.stdout.write(`${out.join("\n")}\n`);
  return 0;
}


// agentmon year: read the logs, show the year, make the cards.

import { access, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { isTemplate, TEMPLATES, toShared, type TemplateId } from "@core/cards";
import { columns as aligned, LINK_PRIVACY, linkBack, linkContents, matchText, NOT_IN_LINK } from "@core/share/contents";
import { buildTokenYear, periodsIn } from "@core/tokenYear/build";
import { caveats, highlights, reportText, storyGuide, type Highlight } from "@core/tokenYear/report";
import { placeholders, projectNames, readStory } from "@core/tokenYear/story";
import { defaultMonth, isMonth } from "@core/tokenYear/period";
import type { TokenParts } from "@core/reported";
import type { TokenYear } from "@core/tokenYear/types";
import type { Snapshot } from "@core/types";
import { describeOptions, oneOf, parse, UsageError, type Options } from "../args.js";
import { canOpen, openPath, type MadeCard } from "../cards.js";
import { ask, copyText } from "../clipboard.js";
import { ledgerIsOn, loadSnapshot } from "../data.js";
import { drawCards, keptStory, linkFor, noCards, readHandle, readPeriodWith, readRival, saidOnCards, type Told } from "../draw.js";
import { VERSION } from "../meta.js";
import { terminalPicture, wrapText } from "../terminalCard.js";

const OPTIONS: Options = {
  period: { value: "<period>", help: "2026, 2026-12 or last-90d" },
  handle: { value: "<name>", help: "put @name on the cards" },
  vs: { value: "<link>", help: "put yours next to a friend's, from the link they sent" },
  share: { help: "make a link friends can answer; shows what it holds and asks first" },
  template: { value: "<card>", help: "make one card: poster, type, receipt, twist, roast, or versus with --vs" },
  out: { value: "<folder>", help: "where the cards go (default: token-year-<period> in your home folder)" },
  story: { value: "<file>", help: "captions and a roast written by your agent, as JSON; - reads them from stdin" },
  json: { help: "print the figures as JSON; makes cards only with --out" },
  open: { help: "open the cards afterwards, even when run by an agent" },
  "no-open": { help: "do not open the cards afterwards" },
  yes: { help: "with --share, make the link without asking" },
  help: { short: "h", help: "show this help" },
};

type Command = "year" | "month";
const help = (command: Command) => `agentmon ${command}: your ${command} with coding agents, as cards to post

Usage
  agentmon ${command} [options]

${command === "year" ? "This year, or last year in January and February. For a month: agentmon month." : "This month, or last month in its first week. For the year: agentmon year."}

Options
${describeOptions(OPTIONS)}

Cards
${TEMPLATES.map((t) => `  ${t.id.padEnd(9)}${t.about}`).join("\n")}

Reads ~/.claude, ~/.codex and OpenCode, and draws on this machine. Nothing is
uploaded. Cards hold totals, dates and model names, never project names or prompts.
A link holds only what --share lists, inside the link itself.
`;

/** Shown in the home folder's short form, the way a shell would. */
const tilde = (path: string) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

async function loadStory(from: string, year: TokenYear, snap: Snapshot): Promise<Told> {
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
  return { ...story, source: value };
}

/** Why there is nothing to draw, and what to try. */
function nothing(year: TokenYear, snap: Snapshot): string {
  const known = periodsIn(snap).filter((id) => isMonth(id) === isMonth(year.period.id));
  if (!known.length) return "No Claude Code, Codex or OpenCode history was found on this machine, so there is nothing to draw yet.\n";
  const had = known.slice(0, 3).join(", ") + (known.length > 3 ? " and earlier" : "");
  return `No activity in ${year.period.label}. The logs on this machine cover ${had}: try --period ${known[0]}.\n`;
}

/** Show what a link would hold, ask, and only then make it. */
async function share(y: TokenYear, handle: string | null, yes: boolean, command: Command, repeat: string): Promise<number> {
  const link = linkFor(y, handle);
  if (!link) throw new UsageError(`${y.period.label} is too long for a link. Use a year, a month, or up to last-366d.`);
  const tty = !!process.stdout.isTTY;
  const cols = Math.min(process.stdout.columns ?? 80, 100);
  const out = (lines: string[]) => process.stdout.write(`${lines.join("\n")}\n`);
  const picture = tty ? terminalPicture(y, cols, process.stdout.getColorDepth()) : null;
  const rows = linkContents(link);
  const width = Math.max(...rows.map((r) => r.label.length)) + 2;
  out([...(picture ? [picture, ""] : []), "This is everything the link would hold:", ...aligned(rows).flatMap((l) => wrapText(l.replace(/ {2,}/, (s) => "\u00a0".repeat(s.length)), cols - 2, width).map((x) => `  ${x.replace(/\u00a0/g, " ")}`)), "", ...wrapText(NOT_IN_LINK, cols), ...wrapText(LINK_PRIVACY, cols)]);
  if (!yes) {
    if (!tty || !process.stdin.isTTY) {
      out(["", `No link was made. Show this list to the person whose year it is. If they agree, run: npx -y agentmon@latest ${command} --share --yes${repeat}`]);
      return 0;
    }
    if (!(await ask("\nMake the link?"))) {
      out(["No link was made."]);
      return 0;
    }
  }
  const copied = tty && (await copyText(link));
  out(["", copied ? "Your link, copied:" : "Your link:", link, "", "It opens to your Poster, and whoever gets it can put their year next to yours."]);
  return 0;
}

const NO_PNG = "These are SVG files, because the image renderer is not available here. X and LinkedIn need PNG: open a card in a browser and take a screenshot.";
const isSvg = (cards: MadeCard[]) => cards.some((c) => Object.values(c.files).some((f) => f.endsWith(".svg")));

export const year = (argv: string[]) => recap(argv, "year");
export const month = (argv: string[]) => recap(argv, "month");

async function recap(argv: string[], command: Command): Promise<number> {
  const args = parse(argv, OPTIONS);
  if (args.has("help")) {
    process.stdout.write(help(command));
    return 0;
  }
  if (args.positionals.length) throw new UsageError(`agentmon ${command} does not take "${args.positionals[0]}". For another ${command} use --period ${/^20\d\d(-\d\d)?$/.test(args.positionals[0]) ? args.positionals[0] : command === "year" ? "2025" : "2026-11"}.`);
  const rival = readRival(args.values.vs);
  const period = readPeriodWith(rival, args.values.period, command === "month" ? defaultMonth() : undefined);
  const handle = readHandle(args.values.handle);
  const template = oneOf("template", args.values.template, TEMPLATES.map((t) => t.id));
  if (template === "versus" && !rival) throw new UsageError("The Versus card needs someone to face: add --vs and the link they sent you.");
  if (args.has("yes") && !args.has("share")) throw new UsageError("--yes goes with --share.");
  if (args.has("share")) {
    const other = ["vs", "template", "out", "story", "json", "open"].find((o) => args.has(o));
    if (other) throw new UsageError(other === "vs" ? "Use --vs without --share: it already ends with a link to send back." : `--share makes a link, not files, so it does not take --${other}.`);
  }
  if (args.has("open") && args.has("no-open")) throw new UsageError("Choose --open or --no-open, not both.");
  if (args.values.story && args.values.story !== "-") await access(args.values.story).catch(() => { throw new UsageError(`--story: ${args.values.story} does not exist.`); });

  const tty = !!process.stdout.isTTY && !args.has("json");
  if (tty && process.stderr.isTTY) process.stderr.write("Reading your logs...");
  const snap = await loadSnapshot();
  if (tty && process.stderr.isTTY) process.stderr.write("\r\u001b[K");
  const y = buildTokenYear(snap, period);
  // What has to be said again for the next command to be about the same cards.
  const repeat = [args.values.period && ` --period ${period.id}`, handle && ` --handle ${handle}`].filter(Boolean).join("");
  if (args.has("share") && y.totals.activeDays) {
    return share(y, handle, args.has("yes"), command, repeat);
  }
  const written = args.values.story ? await loadStory(args.values.story, y, snap) : null;
  const story = written ?? (await keptStory(y, args.values.out, snap));
  const templates: TemplateId[] | undefined = template && isTemplate(template) ? [template, ...(rival ? (["versus"] as const) : [])] : undefined;
  const options = { templates, handle, rival: rival ?? undefined };
  const h = highlights(y);
  const match = h && rival ? matchText(toShared(y, handle)!, rival) : null;

  if (args.has("json")) {
    const made = h && args.values.out ? await drawCards(y, args.values.out, options, story) : null;
    process.stdout.write(`${JSON.stringify({ version: 2, agentmon: VERSION, tokens: { counted: y.totals.counted, reported: y.totals.reported, undated: y.totals.undated, total: y.totals.tokens } satisfies TokenParts, tokenYear: y, placeholders: h ? placeholders(y) : {}, ...(match ? { match, link: linkFor(y, handle, rival) } : {}), ...(made ? { folder: made.folder, cards: made.cards } : {}) }, null, 2)}\n`);
    return 0;
  }
  if (!h) {
    process.stderr.write(nothing(y, snap));
    return 1;
  }

  const { folder, cards, page, link } = await drawCards(y, args.values.out, options, story);
  if (!cards.length) {
    process.stderr.write(`${noCards(y)}\n`);
    return 1;
  }
  const opened = !args.has("no-open") && (args.has("open") || tty) && canOpen() && (await openPath(page));
  const images = cards.reduce((n, c) => n + Object.keys(c.files).length, 0);
  const out: string[] = [];

  if (tty) {
    const depth = process.stdout.getColorDepth();
    const paint = (code: string, s: string) => (depth > 1 ? `\u001b[${code}m${s}\u001b[0m` : s);
    const columns = Math.min(process.stdout.columns ?? 80, 100);
    const picture = terminalPicture(y, columns, depth);
    if (picture) out.push(picture, "");
    out.push(paint("1", h.title), paint("2", h.facts), ...(h.includes ? wrapText(h.includes, columns).map((l) => paint("2", l)) : []), "");
    if (story?.summary) out.push(...wrapText(story.summary, columns), "");
    if (match) out.push(paint("1", match.line), paint("2", match.dates), ...(match.note ? wrapText(match.note, columns).map((l) => paint("2", l)) : []));
    const rows: Highlight[] = match ? match.rows : h.rows;
    const width = Math.max(...rows.map((r) => r.label.length)) + 2;
    for (const r of rows) {
      const lines = wrapText(`${r.label.padEnd(width - 1, "\u00a0")} ${r.text}${r.detail ? ` (${r.detail.replace(/\.$/, "")})` : ""}`, columns, width);
      // The label and the detail are quieter than the fact between them.
      let loud = r.text.length;
      for (const l of lines) {
        const fact = l.slice(width);
        out.push(paint("2", l.slice(0, width).replace(/\u00a0/g, " ")) + fact.slice(0, loud) + (fact.length > loud ? paint("2", fact.slice(loud)) : ""));
        loud = Math.max(0, loud - fact.length - 1);
      }
    }
    const notes = caveats(y, ledgerIsOn());
    if (notes.length) out.push("", paint("1", "Before you trust the total"), ...notes.flatMap((n) => wrapText(`- ${n}`, columns, 2)));
    out.push("", `${images} images are in ${paint("1", tilde(folder))}`, opened ? "The page showing them is open in your browser." : `Open ${tilde(page)} to see them all.`);
    if (story && !written) out.push(paint("2", `The words are the ones from last time. Delete ${tilde(join(folder, "story.json"))} to drop them.`));
    if (!handle) out.push(paint("2", "Add --handle yourname to put your name on them."));
    if (rival && link) out.push("", paint("1", "Send this back. It opens to the match:"), link, "", ...wrapText(`It holds both years: how busy each day was, the totals, your agent type, tools and habits, and ${handle ? "your name" : "no name for you, unless you add --handle yourname"}. ${NOT_IN_LINK} ${LINK_PRIVACY}`, columns).map((l) => paint("2", l)));
    else if (link) out.push(paint("2", "Add --share for a link a friend can put their year next to."));
  } else {
    out.push(reportText(y, ledgerIsOn()), "");
    if (story?.summary) out.push(`Summary: ${story.summary}`, "");
    if (match) out.push(match.line, match.dates, ...(match.note ? [match.note] : []), ...aligned(match.rows).map((l) => `  ${l}`), "");
    out.push(`Made ${images} images in ${folder}`, `Page showing them all: ${page}${opened ? " (opened)" : ""}`, "");
    for (const c of cards) out.push(`${c.name}: ${c.files.wide}`, `  Post: ${c.post.replace(link ?? "\0", "<the link below>").replace(/\s+/g, " ")}`);
    out.push("Each card is also there as -tall (LinkedIn, Instagram) and -story.");
    if (rival && link) out.push("", ...linkBack(link, "To add one, run this again with --handle and a name."));
    else if (link) out.push("", `A link friends can answer: run npx -y agentmon@latest ${command} --share${repeat} to see what it would hold.`);
    const said = saidOnCards(story);
    if (said.length) out.push("", written ? "Your words, as they are on the cards:" : "The words on the cards are the ones from last time:", ...said.map((l) => `  ${l}`));
    if (!written && !rival) {
      out.push(
        "",
        `To put ${story ? "new" : "your own"} words on the cards, write a story and run this again. For example:`,
        `  npx -y agentmon@latest ${command}${repeat} --open --story - <<'STORY'`,
        '  {"by": "claude", "roast": ["<the oddest habit in the figures below>", "<a shorter one>"]}',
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


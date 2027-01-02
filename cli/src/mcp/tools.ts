// What an agent may ask. The questions about usage are answered with totals, dates and
// model names. Project names, and those of skills, MCP servers and subagents, are given
// only for one of them and only when asked for. Prompts, code and session titles are read
// out by the three tools in handoffTools.ts alone, in projects where the person has allowed that.
//
// The logs, and the code that reads them, load on the first question, so a client
// that only wants the list gets it at once.

import type { Period } from "@core/tokenYear/period";
import { UsageError } from "../args.js";
import { HANDOFF_TOOLS } from "./handoffTools.js";
import { ToolError, type Schema, type Tool } from "./protocol.js";

const PERIOD: Schema = { type: "string", description: "A year (2026), a month (2026-12) or the last days (last-30d)." };
const HANDLE: Schema = { type: "string", description: "Name to print on the card, without the @. Letters, digits and underscores, up to 15. Ask the person; leave it out if they do not want one." };
const CARDS = ["poster", "type", "receipt", "twist", "roast", "versus"] as const;
const READS = { readOnlyHint: true, openWorldHint: false } as const;

const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false });

const load = async () => {
  const [{ ledgerIsOn, loadSnapshot }, { buildTokenYear }, period, report, spend, story, contents, draw] = await Promise.all([
    import("../data.js"),
    import("@core/tokenYear/build"),
    import("@core/tokenYear/period"),
    import("@core/tokenYear/report"),
    import("@core/tokenYear/spend"),
    import("@core/tokenYear/story"),
    import("@core/share/contents"),
    import("../draw.js"),
  ]);
  return { snap: await loadSnapshot(), ledgerIsOn, buildTokenYear, ...period, ...report, ...spend, ...story, ...contents, ...draw };
};
type Core = Awaited<ReturnType<typeof load>>;

/** A mistake in what was asked is for the agent to fix, whichever part found it. */
const tool = (t: Omit<Tool, "run">, run: (core: Core, args: Record<string, unknown>) => Promise<string> | string): Tool => ({
  ...t,
  run: async (args) => {
    try {
      return await run(await load(), args);
    } catch (e) {
      throw e instanceof UsageError ? new ToolError(e.message) : e;
    }
  },
});

const period = (core: Core, text: unknown, fallback: string | undefined, name = "period"): Period => core.readPeriod((text as string | undefined) ?? fallback, name);

export const TOOLS: readonly Tool[] = [
  tool(
    {
      name: "token_year",
      title: "Token Year",
      description:
        "The person's year with coding agents (Claude Code, Codex, OpenCode), from the logs on this machine and, for days whose logs are gone, Claude Code's own count: tokens, agent type, plot twist, busiest day, streaks, top model and list price, plus the rules and figures for writing captions. Use it when they ask for their Token Year, a recap, a wrapped or a roast of their year, and for the same of a month. Then call render_card with the same period.",
      inputSchema: object({ period: { ...PERIOD, description: `${PERIOD.description} Left out, it is this year, or last year in January and February.` } }),
      annotations: READS,
    },
    (core, a) => {
      const y = core.buildTokenYear(core.snap, period(core, a.period, undefined));
      if (!y.totals.activeDays) return core.reportText(y);
      return [core.reportText(y, core.ledgerIsOn()), "", "To make the cards, call render_card. You may pass a story in your own words.", "", core.storyGuide(y)].join("\n");
    },
  ),
  tool(
    {
      name: "render_card",
      title: "Make Token Year cards",
      description:
        "Draws Token Year cards as PNG files on this machine and returns their paths, a page showing them all, and a post to go with each. Puts them in a token-year folder in the home folder, replacing cards made there before and keeping the words of an earlier story unless you pass a new one. Nothing is uploaded or posted.",
      inputSchema: object({
        card: { type: "string", enum: CARDS, description: "One card. Left out, all are made. versus needs vs." },
        period: { ...PERIOD, description: `${PERIOD.description} Left out, it is this year, or last year in January and February. With vs it is always the period of the link.` },
        handle: HANDLE,
        vs: { type: "string", description: "A Token Year link that a friend sent this person. Adds the Versus card and a link to send back. It is read here and never opened." },
        story: {
          ...object({
            by: { type: "string", enum: ["claude", "codex", "opencode", "other"], description: "Who is writing." },
            type: { type: "string", description: "Under the agent type's name, as the person speaking. Up to 80 characters." },
            twist: { type: "string", description: "Under the plot twist, as the person speaking. The card states the twist, so this answers it. Up to 100 characters." },
            roast: { type: "array", items: { type: "string" }, description: "One to three lines, you speaking to them, up to 100 characters each." },
            summary: { type: "string", description: "A few sentences for this person, shown on the page and not on a card. Up to 500 characters." },
          }),
          description: "Your own words for the cards. Write figures only as {{placeholders}} from token_year; digits and spelled-out numbers are refused.",
        },
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (core, a) => {
      const rival = core.readRival(a.vs as string | undefined, "vs");
      const y = core.buildTokenYear(core.snap, core.readPeriodWith(rival, a.period as string | undefined, undefined, "period"));
      if (!y.totals.activeDays) throw new ToolError(core.reportText(y));
      const read = a.story === undefined ? null : core.readStory(a.story, y, core.projectNames(core.snap));
      if (read?.problems) throw new ToolError(`The story was not used:\n${read.problems.map((p) => `- ${p}`).join("\n")}\nNo cards were made. Fix these and call render_card again.`);
      const card = a.card as (typeof CARDS)[number] | undefined;
      if (card === "versus" && !rival) throw new ToolError("The Versus card needs someone to face: pass vs, the link they were sent.");
      const told = read ? { ...read.story, source: a.story } : await core.keptStory(y, undefined, core.snap);
      const said = core.saidOnCards(told);
      const { page, cards, link } = await core.drawCards(
        y,
        undefined,
        { templates: card && [card, ...(rival ? (["versus"] as const) : [])], handle: core.readHandle(a.handle as string | undefined, "handle"), rival: rival ?? undefined },
        told,
      );
      if (!cards.length) throw new ToolError(core.noCards(y));
      return [
        ...cards.flatMap((c) => [`${c.name}: ${c.files.wide}`, `  Shows: ${c.alt}`, `  Post: ${c.post.replace(link ?? "\0", "<the link below>").replace(/\s+/g, " ")}`]),
        "",
        "Each card is also there as -tall (LinkedIn, Instagram) and -story.",
        `Page showing them all: ${page}`,
        ...(said.length ? ["", read ? "Your words, as they are on the cards:" : "The words on the cards are the ones from last time:", ...said.map((l) => `  ${l}`), ""] : []),
        ...(rival && link ? ["", ...core.linkBack(link, "To add one, call this again with handle."), ""] : []),
        "Show the person the picture or give them the page. They decide what to post.",
      ].join("\n");
    },
  ),
  tool(
    {
      name: "share_link",
      title: "Make a Token Year link",
      description:
        "A link that opens to this person's Poster, where a friend can put their own year next to it. The first call lists everything the link would hold. Show them that list and ask. Only if they agree, call again with agreed: true to get the link. Making it sends nothing.",
      inputSchema: object({ period: { ...PERIOD, description: `${PERIOD.description} Left out, it is this year, or last year in January and February.` }, handle: HANDLE, agreed: { type: "boolean", description: "True only after the person has seen the list and said yes." } }),
      annotations: READS,
    },
    (core, a) => {
      const y = core.buildTokenYear(core.snap, period(core, a.period, undefined));
      if (!y.totals.activeDays) throw new ToolError(core.reportText(y));
      const link = core.linkFor(y, core.readHandle(a.handle as string | undefined, "handle"));
      if (!link) throw new ToolError(`${y.period.label} is too long for a link. Use a year, a month, or up to last-366d.`);
      return [
        "This is everything the link would hold:",
        ...core.columns(core.linkContents(link)).map((l) => `  ${l}`),
        "",
        core.NOT_IN_LINK,
        core.LINK_PRIVACY,
        "",
        ...(a.agreed === true ? ["The link:", link] : ["Show them this list and ask. If they agree, call share_link again with agreed: true."]),
      ].join("\n");
    },
  ),
  tool(
    {
      name: "usage_summary",
      title: "Usage summary",
      description: "Tokens, list price, prompts, sessions, cache use, and a split by model and tool for one period, from the coding agent logs on this machine. Tokens include what Claude Code itself reports for days whose logs are gone, and the answer says how much that is; the rest is from logs alone.",
      inputSchema: object({ period: { ...PERIOD, description: `${PERIOD.description} Left out, it is last-30d.` } }),
      annotations: READS,
    },
    (core, a) => core.usageText(core.buildTokenYear(core.snap, period(core, a.period, "last-30d"))),
  ),
  tool(
    {
      name: "what_drove_spend",
      title: "What drove the spend",
      description: "Where the list-price cost of a period came from, by the logs that are left: models, kinds of tokens, tools, subagents, skills, MCP servers, effort levels, the most expensive days, sessions and projects.",
      inputSchema: object({
        period: { ...PERIOD, description: `${PERIOD.description} Left out, it is last-30d.` },
        names: { type: "boolean", description: "Name the projects, skills, MCP servers and subagents instead of numbering them. Only when the person asks, since the names then become part of this conversation." },
      }),
      annotations: READS,
    },
    (core, a) => {
      const p = period(core, a.period, "last-30d");
      return core.spendText(core.spendIn(core.snap, p), core.buildTokenYear(core.snap, p), a.names === true);
    },
  ),
  tool(
    {
      name: "compare_periods",
      title: "Compare two periods",
      description: "How usage changed from one period to another: tokens, list price, days, prompts, cache use and top model. Says when part of a total is only reported by Claude Code, whose logs for those days are gone.",
      inputSchema: object({ from: { ...PERIOD, description: `The earlier or base period. ${PERIOD.description}` }, to: { ...PERIOD, description: `The period to compare with it. ${PERIOD.description}` } }, ["from", "to"]),
      annotations: READS,
    },
    (core, a) => core.compareText(core.buildTokenYear(core.snap, period(core, a.from, undefined, "from")), core.buildTokenYear(core.snap, period(core, a.to, undefined, "to"))),
  ),
  ...HANDOFF_TOOLS,
];

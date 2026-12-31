import { SESSION_SORTS } from "@core/explore";
import { fmtCompact, fmtDuration, fmtNum } from "@core/format";
import { sourceLabel } from "@core/models";
import type { SessionRecord } from "@core/types";
import { plural } from "@core/tokenYear/words";
import { tok } from "../../data.js";
import { ranking, spark } from "../charts.js";
import { clean, line, span, wrap, type Line } from "../line.js";
import type { Column } from "../table.js";
import { clock, heading, listScreen, price, priceLine, shortDay, stack, unpricedNote, type Props, type Screen } from "./common.js";
import { madeOf, nothing } from "./spend.js";

/** Some sessions have no title, so they go by where and when they happened. */
export const sessionName = (s: SessionRecord) => clean(s.title || "") || `${clean(s.projectName)}, ${clock(s.firstTs)}`;

function detail(p: Props, s: SessionRecord, width: number): Line[] {
  const { theme, view } = p;
  const cut = view.session(s.sessionId);
  const tokens = tok(s.usage);
  const same = shortDay(s.firstTs) === shortDay(s.lastTs);
  const when = same ? `${shortDay(s.firstTs)}, ${clock(s.firstTs)} to ${clock(s.lastTs)}` : `${shortDay(s.firstTs)}, ${clock(s.firstTs)} to ${shortDay(s.lastTs)}, ${clock(s.lastTs)}`;
  const replies = cut.replies();
  const helpers = cut.subagents();
  return stack(
    [
      ...wrap(heading(theme, sessionName(s)), width),
      ...wrap(line(span(`${clean(s.projectName)}, ${sourceLabel(s.source)}. ${when}${s.durationMs >= 60_000 ? ` (${fmtDuration(s.durationMs)})` : ""}`, theme.muted)), width),
    ],
    [
      ...wrap(priceLine(theme, s, tokens), width),
      ...wrap(line(`${fmtCompact(tokens)} tokens in ${plural(s.messageCount, "reply", "replies")}${s.userPromptCount ? ` to ${plural(s.userPromptCount, "prompt")}` : ""}`), width),
      ...(s.unpriced && s.unpriced < tokens ? wrap(unpricedNote(theme, s.unpriced), width, 2) : []),
    ],
    replies.length > 2 ? [heading(theme, "Tokens, reply by reply"), line(span(spark(replies, Math.min(width, 80)), theme.accent)), line(span(`The largest is ${fmtCompact(Math.max(...replies))}.`, theme.muted))] : [],
    [heading(theme, "Models"), ...madeOf(p, cut, width, "model")],
    [heading(theme, "By kind of token"), ...madeOf(p, cut, width)],
    cut.tools().length ? [heading(theme, `Tool calls: ${fmtNum(s.toolCallCount)}`), ...ranking(theme, cut.tools().slice(0, 8).map((t) => ({ name: clean(t.name), value: t.count, text: fmtNum(t.count) })), width)] : [],
    helpers.length ? [heading(theme, "Subagents"), ...ranking(theme, helpers.slice(0, 6).map((h) => ({ name: clean(h.agentType), value: h.tokens, text: `${fmtCompact(h.tokens)} tokens` })), width)] : [],
  );
}

export function sessions(p: Props): Screen {
  const { theme, view } = p;
  const rows = view.sessions();
  if (!rows.length) return { lines: nothing(p), stage: {} };
  const columns: Column<SessionRecord>[] = [
    { head: "Last used", width: 11, drop: 5, cell: (s) => shortDay(s.lastTs), sorts: ["recent"], style: () => theme.muted },
    { head: "Session", width: 18, grow: true, cell: sessionName, style: (s) => (s.title ? {} : theme.muted) },
    { head: "Project", width: 16, drop: 3, cell: (s) => s.projectName, style: () => theme.muted },
    { head: "Agent", width: 11, drop: 1, cell: (s) => sourceLabel(s.source), style: () => theme.muted },
    { head: "Length", width: 8, right: true, drop: 2, cell: (s) => fmtDuration(s.durationMs), sorts: ["length"], style: () => theme.muted },
    { head: "Tokens", width: 8, right: true, drop: 4, cell: (s) => fmtCompact(tok(s.usage)), sorts: ["tokens"] },
    { head: "List price", width: 12, right: true, cell: (s) => price(s, tok(s.usage)), sorts: ["cost"] },
  ];
  return listScreen(p, {
    id: "sessions",
    head: [],
    rows,
    sorts: SESSION_SORTS,
    columns,
    keyOf: (s) => s.sessionId,
    fields: (s) => [s.title, s.projectName, sourceLabel(s.source), ...s.models.map((m) => m.label)],
    detail: (s, w) => detail(p, s, w),
    only: (s) => ({ do: "only", what: "project", key: s.projectPath, label: s.projectName }),
    noun: ["session", "sessions"],
  });
}

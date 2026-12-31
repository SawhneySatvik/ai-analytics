import { PROJECT_SORTS, SESSION_SORTS } from "@core/explore";
import { fmtCompact, fmtNum } from "@core/format";
import type { ProjectRecord } from "@core/types";
import { plural } from "@core/tokenYear/words";
import { tok } from "../../data.js";
import { bar, dayBars } from "../charts.js";
import { clean, ends, line, span, wrap, type Line } from "../line.js";
import type { Column } from "../table.js";
import { heading, listScreen, nameWidth, pair, price, priceLine, shortDay, stack, unpricedNote, type Props, type Screen } from "./common.js";
import { sessionName } from "./sessions.js";
import { chartSpan, madeOf, nothing } from "./spend.js";

/** Two folders called "app" are told apart by the folder they are in. */
export function projectNames(rows: ProjectRecord[]): Map<string, string> {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.projectName, (seen.get(r.projectName) ?? 0) + 1);
  return new Map(
    rows.map((r) => {
      const parts = r.projectPath.split(/[\\/]/).filter(Boolean);
      return [r.projectPath, clean(seen.get(r.projectName)! > 1 && parts.length > 1 ? parts.slice(-2).join("/") : r.projectName)];
    }),
  );
}

function detail(p: Props, r: ProjectRecord, name: string, width: number): Line[] {
  const { theme, view } = p;
  const cut = view.project(r.projectPath);
  const tokens = tok(r.usage);
  const [first, last] = chartSpan(p)!;
  const recent = [...cut.sessions()].sort(SESSION_SORTS[0].compare).slice(0, 5);
  return stack(
    [heading(theme, name), ...wrap(line(span(clean(r.projectPath), theme.muted)), width)],
    [
      ...wrap(priceLine(theme, r, tokens, view.summary().cost), width),
      ...wrap(line(`${fmtCompact(tokens)} tokens in ${plural(r.sessionCount, "session")}, ${shortDay(r.firstTs)} to ${shortDay(r.lastTs)}`), width),
      ...(r.unpriced && r.unpriced < tokens ? wrap(unpricedNote(theme, r.unpriced), width, 2) : []),
    ],
    dayBars(theme, { days: cut.days(), first, last, width, height: 4, measure: p.state.measure }),
    ...pair(width, (w) => madeOf(p, cut, w, "model", 5), (w) => madeOf(p, cut, w, "kind", 5)),
    [
      heading(theme, "Latest sessions"),
      ...recent.map((s) => ends(line(span(shortDay(s.lastTs).padEnd(10), theme.muted), span(sessionName(s), undefined, { do: "open", list: "sessions", key: s.sessionId })), line(span(price(s, tok(s.usage)), theme.muted)), Math.min(width, 80))),
    ],
  );
}

export function projects(p: Props): Screen {
  const { theme, view, state } = p;
  const rows = view.projects();
  if (!rows.length) return { lines: nothing(p), stage: {} };
  const names = projectNames(rows);
  const size = (r: ProjectRecord) => (state.measure === "cost" ? r.cost : tok(r.usage));
  const most = Math.max(...rows.map(size));
  const columns: Column<ProjectRecord>[] = [
    { head: "Project", width: nameWidth([...names.values()], 28), cell: (r) => names.get(r.projectPath)!, sorts: ["name"] },
    { head: "", width: 8, grow: true, drop: 2, cell: () => "", draw: (r, w) => bar(theme, most ? size(r) / most : 0, Math.min(w, 40), false) },
    { head: "Sessions", width: 8, right: true, drop: 1, cell: (r) => fmtNum(r.sessionCount), style: () => theme.muted },
    { head: "Last used", width: 11, right: true, drop: 3, cell: (r) => shortDay(r.lastTs), sorts: ["recent"], style: () => theme.muted },
    { head: "Tokens", width: 8, right: true, cell: (r) => fmtCompact(tok(r.usage)), sorts: ["tokens"] },
    { head: "List price", width: 12, right: true, cell: (r) => price(r, tok(r.usage)), sorts: ["cost"] },
  ];
  return listScreen(p, {
    id: "projects",
    head: [],
    rows,
    sorts: PROJECT_SORTS,
    columns,
    keyOf: (r) => r.projectPath,
    fields: (r) => [r.projectPath],
    detail: (r, w) => detail(p, r, names.get(r.projectPath)!, w),
    only: (r) => ({ do: "only", what: "project", key: r.projectPath, label: r.projectName }),
    noun: ["project", "projects"],
  });
}

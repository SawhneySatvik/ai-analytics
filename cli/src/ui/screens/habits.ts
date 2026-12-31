import { fmtNum } from "@core/format";
import { habitWords } from "@core/phrases";
import { chartSpan } from "@core/view";
import { calendar, hours, legend, ranking } from "../charts.js";
import { beside, clean, line, span, wrap } from "../line.js";
import { scrolled } from "../table.js";
import { heading, stack, type Props, type Screen } from "./common.js";
import { nothing, onlyLogs } from "./spend.js";

export function habits(p: Props): Screen {
  const { theme, view, width, height, state } = p;
  const h = view.habits();
  const gone = new Map(view.reported().days.length ? [...view.days()].filter(([date, d]) => d.reported && !h.days.has(date)) : []);
  const dates = chartSpan(view, undefined, new Map([...h.days, ...gone]));
  if (!dates || !h.busiest) return { lines: nothing(p), stage: {} };
  const inner = width - 2;
  const said = habitWords(h, state.measure).flatMap((parts) => wrap(line(...parts.map((t, i) => (i % 2 ? span(t, theme.strong) : t))), inner));
  said.push(...onlyLogs({ ...p, width: inner }));

  const days = [heading(theme, state.measure === "cost" ? "Every day, by list price" : "Every day, by tokens"), ...calendar(theme, h.days, gone, dates[0], dates[1], inner, state.measure), legend(theme, gone.size > 0)];
  const tools = view.tools().slice(0, 9);
  const calls = ranking(theme, "Tool calls", ["Calls"], tools.map((t) => ({ name: clean(t.name), value: t.count, figures: [fmtNum(t.count)] })), inner >= 100 ? inner - 58 : inner);
  const week = [heading(theme, `Hours of the week, by ${state.measure === "cost" ? "list price" : "tokens"}`), ...hours(theme, h.grid[state.measure], inner >= 100 ? 54 : inner)];
  const lines = stack(said, days, ...(inner >= 100 ? [beside(week, calls, 54, 4, inner - 58)] : [week, calls]));
  const page = scrolled(theme, lines, state.scroll, width, height);
  return { lines: page.lines, stage: { page: height - 1, maxScroll: page.maxScroll } };
}

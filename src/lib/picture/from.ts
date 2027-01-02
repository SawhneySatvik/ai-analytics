// Makes a picture's year out of counted logs, and out of what a shared link holds.

import { dateKey, dateRange } from "../aggregate";
import { TOP_LEVEL } from "../cards/lettering";
import type { SharedYear } from "../cards/shared";
import { take } from "../reported";
import { isLate } from "../tokenYear/build";
import { defaultPeriod, isWhole, type Period } from "../tokenYear/period";
import type { Snapshot } from "../types";
import { totalTokens } from "../usage";
import type { PictureYear } from "./year";

/** What a snapshot says about a period, by default the year a Token Year would be about. */
export function pictureOf(snap: Snapshot, period: Period = defaultPeriod()): PictureYear {
  const dates = dateRange(period.from, period.to);
  const at = new Map(dates.map((d, i) => [d, i]));
  const models = new Map<string, { id: number; name: string; tokens: number; price: number; priced: boolean }>();
  const days: ({ t: number; known: number; late: number; hours: number; by: Map<number, number> } | null)[] = dates.map(() => null);
  const agents = new Set<string>();
  const dayOf = (i: number) => (days[i] ??= { t: 0, known: 0, late: 0, hours: 0, by: new Map() });
  const modelOf = (name: string) => {
    let m = models.get(name);
    if (!m) models.set(name, (m = { id: models.size, name, tokens: 0, price: 0, priced: false }));
    return m;
  };
  const add = (i: number, name: string, t: number) => {
    const [d, m] = [dayOf(i), modelOf(name)];
    d.t += t;
    d.by.set(m.id, (d.by.get(m.id) ?? 0) + t);
    m.tokens += t;
    return [d, m] as const;
  };
  for (const m of snap.messages) {
    const i = at.get(dateKey(m.ts));
    const t = totalTokens(m.usage);
    if (i === undefined || !t) continue;
    const hour = new Date(m.ts).getHours();
    const [day, model] = add(i, m.modelLabel, t);
    day.hours |= 1 << hour;
    day.known += t;
    if (isLate(hour)) day.late += t;
    model.price += m.cost;
    model.priced ||= m.priced;
    agents.add(m.source);
  }
  // Tokens whose logs are gone, which Claude Code still reports: a day and a model, but no hour and no price.
  const extra = take(snap.reported, { from: period.from, to: period.to, whole: isWhole(period) });
  const dated = new Map<string, number>();
  for (const d of extra.days) {
    add(at.get(d.date)!, d.label, d.tokens);
    dated.set(d.label, (dated.get(d.label) ?? 0) + d.tokens);
  }
  for (const m of extra.models) modelOf(m.label).tokens += Math.max(0, m.tokens - (dated.get(m.label) ?? 0));
  if (extra.tokens) agents.add("claude");

  const sorted = [...models.values()].sort((a, b) => b.tokens - a.tokens);
  const tokens = sorted.reduce((n, m) => n + m.tokens, 0);
  return {
    start: period.from,
    // As on the cards: of what has an hour, and nothing where most of the day has none.
    days: days.map((d) => d && { t: d.t, late: d.known * 2 < d.t ? 0 : d.late / d.known, hours: d.hours, by: sorted.map((m) => d.by.get(m.id) ?? 0) }),
    models: sorted.map((m) => ({ name: m.name, tokens: m.tokens, share: m.tokens / (tokens || 1), price: m.priced ? m.price : null })),
    agents: agents.size,
    tokens,
    reported: extra.tokens,
    undated: extra.undated,
    most: Math.max(0, ...days.map((d) => d?.t ?? 0)),
    active: days.filter(Boolean).length,
  };
}

/** The last year there is anything from, or 0. */
export const lastYearOf = (snap: Snapshot) => snap.messages.reduce((last, m) => Math.max(last, new Date(m.ts).getFullYear() || 0), 0);

/** What has been counted so far while logs are still being read: each day's tokens and the part of them after 8pm. */
export function pictureSoFar(days: ReadonlyMap<string, readonly [tokens: number, late: number]>, period: Period = defaultPeriod()): PictureYear {
  const list = dateRange(period.from, period.to).map((d) => {
    const [t, late] = days.get(d) ?? [0, 0];
    return t ? { t, late: late / t } : null;
  });
  const tokens = list.reduce((n, d) => n + (d?.t ?? 0), 0);
  return { start: period.from, days: list, models: [], agents: 1, tokens, reported: 0, undated: 0, most: Math.max(0, ...list.map((d) => d?.t ?? 0)), active: list.filter(Boolean).length };
}

/** What a shared link holds: a day's height, whether most of it was late, and how many models there were. */
export function pictureOfShared(s: SharedYear): PictureYear {
  const share = 1 / (s.models || 1);
  return {
    start: s.start,
    days: s.days.map((d) => (d.level ? { t: (d.level / TOP_LEVEL) * s.busiestTokens, late: d.late ? 1 : 0 } : null)),
    // Their names and sizes are not in a link, so they are all the same size.
    models: Array.from({ length: s.models }, () => ({ name: "", tokens: s.tokens * share, share, price: null })),
    agents: s.tools.length,
    tokens: s.tokens,
    reported: s.reported,
    undated: s.undated,
    most: s.busiestTokens,
    active: s.activeDays,
  };
}

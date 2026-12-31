// The days as they are counted, for a page to draw while the rest is still being read.
// A reply copied into another log is counted once here too, so the figure on show does
// not shrink at the end; which copy is the fuller one is only settled when all are read.

import { dateKey } from "../aggregate";
import type { ParsedFile } from "../sources/types";
import { isLate } from "../tokenYear/build";
import { totalTokens } from "../usage";

export type DaySum = [date: string, tokens: number, late: number];

export class Tally {
  private seen = new Set<string>();
  private days = new Map<string, DaySum>();
  private changed = new Set<string>();

  add(log: ParsedFile): void {
    for (const m of log.messages) {
      const tokens = m.ts > 0 ? totalTokens(m.usage) : 0;
      if (!tokens || this.seen.has(m.messageId)) continue;
      this.seen.add(m.messageId);
      const date = dateKey(m.ts);
      const day = this.days.get(date) ?? [date, 0, 0];
      day[1] += tokens;
      if (isLate(new Date(m.ts).getHours())) day[2] += tokens;
      this.days.set(date, day);
      this.changed.add(date);
    }
  }

  /** The days that changed since this was last asked. */
  take(): DaySum[] {
    const out = [...this.changed].map((date) => this.days.get(date)!);
    this.changed.clear();
    return out;
  }
}

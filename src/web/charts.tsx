// Charts for looking closely: point at a bar, or reach it with the arrow keys, and
// it says what it is. One color marks what is chosen and grey is everything else,
// so no chart needs a legend of hues.

import { useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { dateRange } from "../lib/aggregate";
import { barsOf, heatLevel, runName, sumDays, type Days } from "../lib/explore";
import { fmtCompact, fmtUSD } from "../lib/format";
import { amountText, mostlyReported, reportedPart, type Measure } from "../lib/phrases";
import { fmtDay, fmtHour, MONTH_SHORT, weekdayOf } from "../lib/tokenYear/words";
import { Mascot, useWidth } from "./parts";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const axisText = (m: Measure, v: number) => (m === "cost" ? `$${v >= 1000 ? fmtCompact(v) : Number.isInteger(v) ? v : v.toFixed(v < 0.01 ? 4 : 2)}` : fmtCompact(v));

/** Round steps up the side: one, two or five of something, and at most four of them. */
export function steps(top: number): number[] {
  if (!(top > 0)) return [];
  const size = 10 ** Math.floor(Math.log10(top));
  const step = [0.2, 0.5, 1, 2, 5].map((n) => n * size).find((s) => top / s <= 4) ?? size * 5;
  return Array.from({ length: Math.floor(top / step + 1e-9) }, (_, i) => Number(((i + 1) * step).toPrecision(6)));
}

/** Months that have room, every second or third when they do not, so that the gaps are even. */
function monthMarks(starts: string[], slot: number): { at: number; name: string }[] {
  const turns = starts.flatMap((from, i) => (i === 0 || from.slice(0, 7) !== starts[i - 1].slice(0, 7) ? [{ at: i, month: Number(from.slice(5, 7)) - 1, year: from.slice(2, 4) }] : []));
  // A first month with only a bar or two left of it would push its neighbour off.
  if (turns.length > 1 && (turns[1].at - turns[0].at) * slot < 40) turns.shift();
  const named = [1, 2, 3, 6, 12].map((n) => turns.filter((t) => t.month % n === 0)).find((ts) => ts.every((t, i) => !i || (t.at - ts[i - 1].at) * slot >= 40)) ?? [];
  const years = new Set(starts.map((s) => s.slice(0, 4))).size > 1;
  return named.map((t) => ({ at: t.at, name: MONTH_SHORT[t.month] + (years && t.month === 0 ? ` ${t.year}` : "") }));
}

/** A slider nobody sees: it gives a chart arrow keys, and its value read aloud. */
function Reader({ name, count, at, text, onMove, onPick }: { name: string; count: number; at: number; text: string; onMove: (at: number | null) => void; onPick?: () => void }) {
  return (
    <input
      type="range"
      className="off"
      aria-label={name}
      aria-valuetext={text}
      min={0}
      max={Math.max(0, count - 1)}
      value={at}
      onFocus={() => onMove(at)}
      onBlur={() => onMove(null)}
      onChange={(e) => onMove(Number(e.target.value))}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === "Enter" && onPick) onPick();
      }}
    />
  );
}

export interface BarsProps {
  /** What the chart is of, for someone who cannot see it. */
  name: string;
  days: Days;
  /** The part of each bar to pick out. Without it the whole bar is. */
  pick?: { days: Days; name: string; others: string };
  first: string;
  last: string;
  measure: Measure;
  height?: number;
  /** What the bars leave out. */
  note?: string | null;
  /** Choose the days of a bar. */
  onPick?: (from: string, to: string) => void;
}

const LANE = 46; // where the mascot and its words are
const MASCOT_SIZE = 24;

/** Room on the right for what the lines stand for, so that no bar is under a figure. */
const GUTTER = 44;
const WIDEST = 56;
/** With this much room every bar has its own date. */
const NAMED = 60;

/** A bar for every day, or for every week or more when days do not fit. The mascot stands on the tallest, or wherever you point. */
export function Bars({ name, days, pick, first, last, measure, height = 200, note, onPick }: BarsProps) {
  const [ref, whole] = useWidth<HTMLDivElement>();
  const [pointed, setPointed] = useState<number | null>(null);
  const width = Math.max(0, whole - GUTTER);
  const most = Math.max(1, Math.floor(width / 9));
  const { each, bars, sums, all, part, peak } = useMemo(() => {
    const { each, bars } = barsOf(first, last, most);
    const sums = bars.map((b) => sumDays(days, b.dates));
    const all = sums.map((s) => s[measure]);
    return { each, bars, sums, all, part: pick && bars.map((b) => sumDays(pick.days, b.dates)[measure]), peak: all.indexOf(Math.max(...all)) };
  }, [days, pick, first, last, measure, most]);

  // Other days start with their highest bar again.
  const [shown, setShown] = useState(bars);
  if (shown !== bars) {
    setShown(bars);
    setPointed(null);
  }

  // Nothing is drawn at a guessed width: on a phone the page would be laid out around it.
  if (!whole) return <figure className="bars"><div ref={ref} style={{ height: height + LANE + 44 }} /></figure>;
  const top = all[peak];
  if (!top) return <p className="quiet">{measure === "cost" ? "Nothing here has a price." : "No tokens in these days."} {note}</p>;
  const slot = width / bars.length;
  const thick = Math.min(WIDEST, slot) - 2;
  const at = pointed != null && pointed < bars.length ? pointed : peak;
  const amount = (v: number) => amountText(measure, { cost: v, tokens: v });
  const when = (b: (typeof bars)[number]) => (b.from === b.to ? `${weekdayOf(b.from)} ${fmtDay(b.from)}` : `${fmtDay(b.from)} to ${fmtDay(b.to)}`);
  const told = measure === "tokens" ? reportedPart(sums[at]) : "";
  const gone = sums.map((s) => measure === "tokens" && mostlyReported(s));
  const said = `${when(bars[at])}: ${amount(all[at])}${told && `, ${told}`}${part && pick && part[at] > 0 ? `, ${pick.name} ${amount(part[at])}` : ""}`;
  const some = part?.some((v, i) => v < all[i]);
  const x = at * slot + slot / 2;
  const left = Math.max(0, Math.min(x - MASCOT_SIZE / 2, bars.length * slot - MASCOT_SIZE));
  const flip = x > width * 0.62;
  const indexAt = (e: PointerEvent) => {
    const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / slot);
    return i >= 0 && i < bars.length ? i : null;
  };
  const choose = (i: number) => onPick?.(bars[i].from, bars[i].to);

  return (
    <figure className="bars">
      <figcaption>
        <span>{each === 1 ? "Each bar is a day" : `Each bar is ${runName(each)}`}</span>
        {some && pick && (
          <>
            <span className="key key-pick">{pick.name}</span>
            <span className="key key-rest">{pick.others}</span>
          </>
        )}
        {gone.some(Boolean) && <span className="key key-gone">mostly reported by Claude Code</span>}
        {note && <span>{note}</span>}
      </figcaption>
      <div
        ref={ref}
        className="plot"
        style={{ height: height + LANE }}
        data-pick={onPick ? "" : undefined}
        onPointerMove={(e) => setPointed(indexAt(e))}
        onPointerLeave={(e) => e.pointerType === "mouse" && setPointed(null)}
        onPointerUp={(e) => {
          const i = indexAt(e);
          if (i == null || e.button !== 0) return;
          // A first tap shows a bar, as pointing at it does. A second one chooses it.
          if (e.pointerType === "mouse" || i === pointed) choose(i);
          else setPointed(i);
        }}
      >
        <div className="speaker" aria-hidden="true" style={{ transform: `translateX(${left}px)`, height: LANE }}>
          <Mascot />
          <p data-flip={flip || undefined}>
            <b>{amount(all[at])}</b> {when(bars[at])}
            {part && part[at] > 0 && some && pick ? <span>{`${pick.name}: ${amount(part[at])}`}</span> : told ? <span>{told}</span> : null}
          </p>
        </div>
        <div className="field" style={{ height, right: GUTTER }} aria-hidden="true">
          {steps(top).map((v) => (
            <span key={v} className="step" style={{ bottom: `${(v / top) * 100}%` }}>
              <i>{axisText(measure, v)}</i>
            </span>
          ))}
          <div className="stalks" data-pointing={pointed != null || undefined}>
            {all.map((v, i) => (
              <span key={bars[i].to} style={{ width: slot }} data-at={i === at || undefined} data-gone={gone[i] || undefined}>
                <i style={{ width: thick, height: v ? `max(2px, ${(v / top) * 100}%)` : 0 }} />
                <b style={{ width: thick, height: (part ? part[i] : v) ? `max(2px, ${((part ? part[i] : v) / top) * 100}%)` : 0 }} />
              </span>
            ))}
          </div>
        </div>
        <Reader name={`${name}, ${each === 1 ? "day by day" : `each step is ${runName(each)}`}`} count={bars.length} at={at} text={said} onMove={setPointed} onPick={onPick && (() => choose(at))} />
      </div>
      <div className="axis" aria-hidden="true">
        {slot >= NAMED ? (
          bars.map((b, i) => (
            <span key={b.to} data-under style={{ left: (i + 0.5) * slot }}>
              {fmtDay(b.from)}
            </span>
          ))
        ) : first.slice(0, 7) !== last.slice(0, 7) ? (
          monthMarks(bars.map((b) => b.from), slot).map((m) => (
            <span key={m.at} style={{ left: m.at * slot }}>
              {m.name}
            </span>
          ))
        ) : (
          <>
            <span style={{ left: 0 }}>{fmtDay(bars[0].from)}</span>
            <span data-under style={{ left: (bars.length - 0.5) * slot }}>
              {fmtDay(last)}
            </span>
          </>
        )}
      </div>
    </figure>
  );
}

/** Every reply of a session in order, or the largest of each few. */
export function Replies({ values }: { values: number[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = Math.min(values.length, Math.max(1, Math.floor((width || 300) / 4)));
  const top = Math.max(...values);
  const bars = Array.from({ length: n }, (_, i) => Math.max(...values.slice(Math.floor((i * values.length) / n), Math.max(Math.floor((i * values.length) / n) + 1, Math.floor(((i + 1) * values.length) / n)))));
  return (
    <div ref={ref} className="replies" role="img" aria-label={`${values.length} replies. The largest is ${fmtCompact(top)} tokens.`}>
      {bars.map((v, i) => (
        <i key={i} style={{ height: `${Math.max(3, (v / top) * 100)}%` }} />
      ))}
    </div>
  );
}

function Heat({ level, ...rest }: { level: number } & React.HTMLAttributes<HTMLElement>) {
  return <i className="heat" data-level={level} {...rest} />;
}
export const HeatKey = ({ gone }: { gone?: boolean }) => (
  <p className="heat-key" aria-hidden="true">
    {gone && (
      <span>
        <Heat level={0} data-gone /> Logs gone
      </span>
    )}
    Less {[0, 1, 2, 3, 4].map((l) => <Heat key={l} level={l} />)} More
  </p>
);

/** What a map of squares shows until someone points at one. */
const MOST: Record<Measure, string> = { cost: "Costliest", tokens: "Busiest" };

const weekday = (date: string) => new Date(`${date}T12:00:00`).getDay();

/** Every day as a square, a column to a week. A long time goes on below instead of off the side. `gone`: the days with use but no logs. */
export function Calendar({ days, gone, first, last, measure, onPick, open }: { days: Days; gone: Days; first: string; last: string; measure: Measure; onPick: (day: string) => void; open: (day: string) => ReactNode }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [pointed, setPointed] = useState<number | null>(null);
  const dates = useMemo(() => dateRange(first, last), [first, last]);
  const lead = weekday(first);
  const weeks = Math.ceil((lead + dates.length) / 7);
  const room = width - 34;
  // As large as a year on one line allows, and never too small to hit. Lines are of about the same length.
  const lines = Math.max(1, Math.ceil(weeks / Math.max(1, Math.floor(room / 12))));
  const across = Math.ceil(weeks / lines);
  const cell = Math.min(24, Math.floor(room / Math.max(across, 12)));
  const amounts = dates.map((d) => days.get(d)?.[measure] ?? 0);
  const top = Math.max(...amounts);
  const at = pointed ?? Math.max(0, amounts.indexOf(top));
  const day = days.get(dates[at]) ?? { cost: 0, tokens: 0 };
  const said = `${weekdayOf(dates[at])} ${fmtDay(dates[at])} ${dates[at].slice(0, 4)}: ${day.tokens ? `${fmtCompact(day.tokens)} tokens, ${fmtUSD(day.cost)}` : gone.has(dates[at]) ? `${amountText("tokens", gone.get(dates[at])!)} reported by Claude Code` : "nothing"}`;
  // Squares are smaller than a fingertip, so a finger slides over them and the link below opens the day it stopped on.
  const follow = (e: PointerEvent) => {
    const i = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.dataset.day;
    if (i) setPointed(Number(i));
  };
  const bands = width ? Array.from({ length: lines }, (_, b) => b * across) : [];
  return (
    <div ref={ref} className="calendar">
      <p className="readout" aria-hidden="true">
        {pointed == null && `${MOST[measure]} day: `}
        {said}
      </p>
      <div className="days" onPointerLeave={(e) => e.pointerType === "mouse" && setPointed(null)} onPointerDown={follow} onPointerMove={follow}>
        {bands.map((from) => {
          const wide = Math.min(across, weeks - from);
          const shown = dates.map((date, i) => ({ date, i, week: Math.floor((lead + i) / 7) - from })).filter((d) => d.week >= 0 && d.week < wide);
          const marks = shown.filter((d, n) => (d.date.endsWith("-01") && (d.week < wide - 1 || from + wide >= weeks)) || (n === 0 && !shown.slice(1, 21).some((x) => x.date.endsWith("-01"))));
          return (
            <div key={from} className="weeks" style={{ gridTemplateColumns: `34px repeat(${wide}, ${cell}px)`, gridTemplateRows: `20px repeat(7, ${cell}px)` }} aria-hidden="true">
              {marks.map((m) => (
                <span key={m.date} style={{ gridRow: 1, gridColumn: m.week + 2 }}>
                  {MONTH_SHORT[Number(m.date.slice(5, 7)) - 1]}
                </span>
              ))}
              {[1, 3, 5].map((w) => (
                <span key={w} style={{ gridRow: w + 2, gridColumn: 1 }}>
                  {WEEK[w]}
                </span>
              ))}
              {shown.map((d) => (
                <Heat
                  key={d.date}
                  level={heatLevel(days.get(d.date)?.[measure] ?? 0, top)}
                  data-at={d.i === at || undefined}
                  data-gone={gone.has(d.date) || undefined}
                  style={{ gridRow: weekday(d.date) + 2, gridColumn: d.week + 2 }}
                  data-day={d.i}
                  onPointerUp={(e) => e.pointerType === "mouse" && e.button === 0 && days.has(d.date) && onPick(d.date)}
                />
              ))}
            </div>
          );
        })}
      </div>
      <p className="hint">{days.has(dates[at]) ? open(dates[at]) : <span className="quiet">{gone.has(dates[at]) ? "The logs for this day are gone." : "Nothing on this day."}</span>}</p>
      <Reader name="Every day" count={dates.length} at={at} text={said} onMove={setPointed} onPick={() => days.has(dates[at]) && onPick(dates[at])} />
    </div>
  );
}

const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

/** The hours of the week. */
export function Hours({ grid, measure }: { grid: number[][]; measure: Measure }) {
  const [pointed, setPointed] = useState<number | null>(null);
  const flat = grid.flat();
  const top = Math.max(...flat);
  const at = pointed ?? flat.indexOf(top);
  const [d, h] = [Math.floor(at / 24), at % 24];
  const said = `${DAY_NAMES[d]}, ${fmtHour(h)} to ${fmtHour(h + 1)}: ${flat[at] ? `${amountText(measure, { cost: flat[at], tokens: flat[at] })} in all` : "nothing"}`;
  return (
    <div className="hours">
      <p className="readout" aria-hidden="true">
        {pointed == null && `${MOST[measure]} hour: `}
        {said}
      </p>
      <div className="week" aria-hidden="true" onPointerLeave={(e) => e.pointerType === "mouse" && setPointed(null)}>
        {[0, 6, 12, 18].map((x) => (
          <span key={x} style={{ gridRow: 1, gridColumn: `${x + 2} / span 6` }}>
            {fmtHour(x)}
          </span>
        ))}
        {WEEK.map((w, i) => (
          <span key={w} style={{ gridRow: i + 2, gridColumn: 1 }}>
            {w}
          </span>
        ))}
        {flat.map((v, i) => (
          <Heat key={i} level={heatLevel(v, top)} data-at={i === at || undefined} style={{ gridRow: Math.floor(i / 24) + 2, gridColumn: (i % 24) + 2 }} onPointerEnter={() => setPointed(i)} />
        ))}
      </div>
      <Reader name="Hours of the week" count={flat.length} at={at} text={said} onMove={setPointed} />
    </div>
  );
}

export interface RankRow {
  name: ReactNode;
  id: string;
  value: number;
  figures: [string, string?];
  /** Stands for all that is not listed, so it has no bar to compare. */
  rest?: boolean;
}

/** Names with a bar and their figures, in the same order as in the lists. `by` is the one that the bar measures. */
export function Ranking({ title, heads, by = 0, rows }: { title: string; heads: [string, string?]; by?: 0 | 1; rows: RankRow[] }) {
  if (!rows.length) return null;
  const top = Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <table className="ranking">
      <thead>
        <tr>
          <th scope="col">{title}</th>
          <td aria-hidden="true" />
          {heads.map((head) => (
            <th key={head} scope="col" data-by={(heads.length > 1 && heads.indexOf(head) === by) || undefined}>
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-rest={r.rest || undefined}>
            <th scope="row">{r.name}</th>
            <td aria-hidden="true">{!r.rest && <i style={{ width: `max(2px, ${(r.value / top) * 100}%)` }} />}</td>
            {heads.map((head, i) => (
              <td key={head} data-quiet={i !== by || undefined}>
                {r.figures[i]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

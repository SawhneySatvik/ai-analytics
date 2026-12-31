// The year as an unmade Poster: a line with its months, and the mascot at the end of it.
// While a folder is read, each day stands up as it is counted and the total swells under
// them, drawn by the same lettering as the cards (lib/cards/lettering.ts).

import { useEffect, useRef, useState } from "react";

import { dateRange } from "../lib/aggregate";
import { drawSwell, TOP_LEVEL } from "../lib/cards/lettering";
import { fmtCompact } from "../lib/format";
import { defaultPeriod } from "../lib/tokenYear/period";
import { MONTH_SHORT } from "../lib/tokenYear/words";
import type { Reading } from "./data";
import { Mascot, useWidth } from "./parts";

/** How much of the way there a bar gets in a sixtieth of a second. */
const PULL = 0.14;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Days on their way to what they add up to, redrawn for as long as any is moving. */
function useArriving(target: number[]): number[] {
  const [shown, setShown] = useState<number[]>([]);
  const at = useRef<number[]>([]);
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      const pull = still() ? 1 : 1 - (1 - PULL) ** Math.min(6, (now - last) / 16.7);
      last = now;
      const near = Math.max(...target) / 400;
      let moving = false;
      at.current = target.map((to, i) => {
        const from = at.current[i] ?? 0;
        if (Math.abs(to - from) <= near) return to;
        moving = true;
        return from + (to - from) * pull;
      });
      setShown(at.current);
      if (moving) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

const NO_DAYS: Reading["days"] = new Map();

export function Stage({ days = NO_DAYS, note, tall }: { days?: Reading["days"]; note: string; tall: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [period] = useState(() => defaultPeriod());
  const [dates] = useState(() => dateRange(period.from, period.to));
  const [target, setTarget] = useState<{ days: Reading["days"]; list: number[] }>(() => ({ days, list: dates.map(() => 0) }));
  if (target.days !== days) setTarget({ days, list: dates.map((d) => days.get(d)?.[0] ?? 0) });
  const shown = useArriving(target.list);

  // It takes the room that the steps leave.
  const height = width < 600 ? (tall ? 260 : 170) : tall ? 420 : 230;
  const px = width < 600 ? 4 : 6;
  const base = height - 28;
  const top = Math.max(...shown, 0);
  const total = shown.reduce((a, b) => a + b, 0);
  const room = base - 12 * px - 6;
  const art =
    width && top > 0
      ? drawSwell(fmtCompact(total), shown.map((t) => ({ level: t > 0 ? Math.max(1, (t / top) * TOP_LEVEL) : 0, late: false })), { x: 0, width, base, low: room * 0.42, rise: room * 0.58 })
      : null;
  // On the busiest day so far, or at the end of the line while there is none.
  const peak = art ? shown.indexOf(top) : dates.length - 1;
  const x = Math.max(0, Math.min(width - 12 * px, (art ? art.tips[peak].x : width) - 6 * px));
  const y = (art ? art.tips[peak].y : base) - 11 * px;
  const months = dates.flatMap((d, i) => (d.endsWith("-01") || i === 0 ? [{ name: MONTH_SHORT[Number(d.slice(5, 7)) - 1], at: i / dates.length }] : []));
  const each = Math.ceil(44 / ((width || 1) / 12));
  return (
    <div className="stage-year" ref={ref} style={{ height }} role="img" aria-label={art ? `${fmtCompact(total)} tokens in ${period.label} so far` : `${period.label}, with no days counted yet`}>
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {art ? (
            <>
              <path className="stand" d={art.days} />
              <path className="word" d={art.letters} />
            </>
          ) : (
            <path className="line" d={`M0 ${base}H${width}`} />
          )}
        </svg>
      )}
      <span className="stander" style={{ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`, width: 12 * px }}>
        <Mascot />
      </span>
      {!art && width > 0 && (
        <p className="stand-note" style={{ right: 12 * px + 14, bottom: height - base + 4 * px }}>
          {note}
        </p>
      )}
      <div className="months" aria-hidden="true">
        {months.map((m, i) => i % each === 0 && <span key={m.name + m.at} style={{ left: `${m.at * 100}%` }}>{m.name}</span>)}
      </div>
    </div>
  );
}

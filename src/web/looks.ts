// How one look becomes the next. Every edge that crosses the page is made of a year or
// of the material that arrives, and each look has its own. The change itself is a view
// transition, so the page under it is already the new one, and a press on it ends the
// change and counts. Without that, from the keyboard, or where it is asked for, it is at once.

import { AUTO, AUTO_LOOKS, isLook, lookOf, THEME_KEY, VISIT_KEY, type LookId } from "../lib/themes";

export type Choice = LookId | typeof AUTO;

const root = document.documentElement;
const night = matchMedia("(prefers-color-scheme: dark)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export const chosen = (): Choice => (isLook(root.dataset.theme) ? root.dataset.theme : AUTO);
export const worn = (): LookId => {
  const c = chosen();
  return c === AUTO ? AUTO_LOOKS[night.matches ? "dark" : "light"] : c;
};

// ── who draws in the look ────────────────────────────────────────────────────

/** `settle` goes from 0 to 1 once the edge has passed: shadows fall, windows light up, the monster stands up. */
type Drawer = (look: LookId, settle: number) => void;
const drawers = new Set<Drawer>();
export function onLook(draw: Drawer): () => void {
  drawers.add(draw);
  return () => void drawers.delete(draw);
}
const tell = (settle: number) => drawers.forEach((draw) => draw(worn(), settle));
night.addEventListener("change", () => chosen() === AUTO && tell(1));

/** The year whose skyline and hours the edges are made of: weeks and hours, each 0 to 1. */
export interface Edge {
  weeks: readonly number[];
  hours: readonly number[];
}
/** Somebody's year, for pages without one. */
let edge: Edge = {
  weeks: [2, 3, 5, 4, 6, 3, 4, 5, 3, 2, 4, 6, 7, 5, 3, 0, 4, 5, 6, 8, 5, 6, 4, 7, 9, 6, 5, 7, 4, 5, 3, 1, 0, 0, 5, 6, 7, 8, 9, 12, 17, 20, 18, 14, 11, 9, 8, 6, 7, 5, 6, 8, 3].map((n) => n / 20),
  hours: [3, 1, 0, 0, 0, 0, 1, 2, 9, 16, 20, 18, 11, 14, 19, 17, 15, 12, 8, 9, 13, 12, 9, 6].map((n) => n / 20),
};
export const setEdge = (e: Edge) => void (edge = e);

// ── the edges ────────────────────────────────────────────────────────────────

type Points = (readonly [x: number, y: number])[];
const clamp = (t: number) => Math.max(0, Math.min(1, t));
/** Slow, quick, slow: for something that crosses the page. */
const across = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

/** The weeks as towers, standing on a line (1) or hanging from it (-1). In percent of the page. */
const skyline = (y: number, tall: number, up: 1 | -1): Points => {
  const n = edge.weeks.length;
  return edge.weeks.flatMap((v, i): Points => {
    const top = y - up * tall * (0.1 + 0.9 * v);
    return [[(i / n) * 100, top], [((i + 1) / n) * 100, top]];
  });
};

/** What is already in the new look when the change is `p` of the way. */
const EDGES: Record<Exclude<LookId, "night" | "hatch">, (p: number) => Points> = {
  model: (p) => [[0, 0], [p * 101, 0], [p * 101, 100], [0, 100]],
  plain: (p) => [[100, 0], [100 - p * 101, 0], [100 - p * 101, 100], [100, 100]],
  blueprint: (p) => [[0, 0], [p * 160, 0], [p * 160 - 58, 100], [-58, 100]],
  city: (p) => [[0, 101], ...skyline(138 - p * 142, 36, 1), [100, 101]],
  dark: (p) => [[0, -1], ...skyline(-38 + p * 142, 36, -1), [100, -1]],
  tune: (p) => [
    [0, 0],
    // The top row is late evening, as on the roll. The busiest hours go first.
    ...edge.hours.flatMap((_, r): Points => {
      const x = clamp(p * 1.75 - (1 - edge.hours[23 - r]) * 0.75) * 101;
      return [[x, (r / 24) * 100], [x, ((r + 1) / 24) * 100]];
    }),
    [0, 100],
  ],
  print: (p) => [
    [0, -1],
    ...Array.from({ length: 12 }, (_, i): Points => {
      const y = clamp(p * 1.85 - (((i * 5) % 12) / 12) * 0.85) * 102 - 1;
      return [[(i / 12) * 100, y], [((i + 1) / 12) * 100, y]];
    }).flat(),
    [100, -1],
  ],
};
const polygon = (points: Points, unit = "%") => `polygon(${points.map(([x, y]) => `${x.toFixed(2)}${unit} ${y.toFixed(2)}${unit}`).join(",")})`;

/** A circle of large square pixels around a place on the page. */
function blocks(x: number, y: number, n: number, size: number): string {
  const wide = (j: number) => Math.round(Math.sqrt(Math.max(0, n * n - (j + 0.5) ** 2)));
  const rows = Array.from({ length: n * 2 }, (_, i) => i - n);
  const side = (way: 1 | -1): Points => rows.flatMap((j): Points => [[x + way * wide(j) * size, y + j * size], [x + way * wide(j) * size, y + (j + 1) * size]]);
  return polygon([...side(1), ...side(-1).reverse()], "px");
}

export function arrival(to: LookId, x: number, y: number, quick: boolean): { frames: Keyframe[]; ms: number } {
  const [w, h] = [innerWidth, innerHeight];
  const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
  if (to === "hatch") {
    const steps = quick ? 6 : 13;
    const size = (far * 1.06) / (steps * 2);
    return { ms: quick ? 250 : 780, frames: Array.from({ length: steps + 1 }, (_, i) => ({ clipPath: blocks(x, y, Math.max(1, Math.round(((i / steps) ** 1.5) * steps * 2)), size), easing: "step-end" })) };
  }
  const n = quick ? 14 : 40;
  const at = (i: number) => across(i / n);
  const clip = to === "night" ? (i: number) => `circle(${(at(i) * far * 1.01).toFixed(1)}px at ${x}px ${y}px)` : (i: number) => polygon(EDGES[to](at(i)));
  return { ms: quick ? 250 : to === "city" || to === "dark" ? 950 : 780, frames: Array.from({ length: n + 1 }, (_, i) => ({ clipPath: clip(i) })) };
}

// ── changing ─────────────────────────────────────────────────────────────────

/** Fetched when its button is pointed at, so that it is there when it is pressed. */
export function fetchFace(id: LookId): Promise<unknown> {
  const { face } = lookOf(id).head;
  return document.fonts.load(`40px "${face}"`).catch(() => null);
}

/** Which place in the page is being read, and where it is on the screen. */
function place(): () => void {
  const top = [...document.querySelectorAll("main h1, main h2, main section, main article")].find((e) => e.getBoundingClientRect().bottom > 80);
  const before = top?.getBoundingClientRect().top ?? 0;
  return () => {
    const moved = top ? top.getBoundingClientRect().top - before : 0;
    if (Math.abs(moved) > 1) scrollBy({ top: moved, behavior: "instant" });
  };
}

/**
 * While a look arrives, the browser shows pictures of the page, and a press lands on none of
 * its controls. So a press ends the change, and goes to what it was meant for.
 */
let through = false;
addEventListener("pointerdown", () => {
  through = !!running;
  running?.skipTransition();
}, true);
addEventListener("click", (e) => {
  if (!through || e.target !== root) return;
  through = false;
  const meant = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("a, button, summary, label, input, select");
  meant?.focus({ preventScroll: true });
  meant?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, clientX: e.clientX, clientY: e.clientY }));
}, true);

const SETTLE_MS = 380;
let turn = 0;
let frame = 0;
let running: ViewTransition | null = null;

function settle(mine: number): void {
  const from = performance.now();
  const step = (now: number) => {
    if (mine !== turn) return;
    const t = clamp((now - from) / SETTLE_MS);
    tell(1 - (1 - t) ** 3);
    if (t < 1) frame = requestAnimationFrame(step);
  };
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(step);
}

export interface How {
  /** Where it was pressed. Without it, the change is at once: nobody waits for the keyboard. */
  from?: { x: number; y: number };
  /** The dashboard's: the same edge, in a quarter of a second. */
  quick?: boolean;
}

/** Wear another look. The last press wins, whatever is still on its way. */
export async function wear(to: Choice, { from, quick = false }: How = {}): Promise<void> {
  const mine = ++turn;
  try {
    localStorage.setItem(THEME_KEY, to);
    sessionStorage.removeItem(VISIT_KEY);
  } catch {
    // It lasts until the page is closed, then.
  }
  // The address asked for one look. This is the visitor's own choice, so it goes first from now on.
  const here = new URL(location.href);
  if (here.searchParams.has("look")) {
    here.searchParams.delete("look");
    history.replaceState(history.state, "", here);
  }
  const put = (settled: number) => {
    const back = place();
    if (to === AUTO) delete root.dataset.theme;
    else root.dataset.theme = to;
    tell(settled);
    back();
  };
  const next = to === AUTO ? AUTO_LOOKS[night.matches ? "dark" : "light"] : to;
  const same = next === worn();
  running?.skipTransition();
  if (!from || same || !document.startViewTransition) return put(1);

  await Promise.race([fetchFace(next), new Promise((r) => setTimeout(r, 240))]);
  if (mine !== turn) return;
  const still = calm.matches;
  const change = (running = document.startViewTransition(() => put(still || quick ? 1 : 0)));
  change.finished.finally(() => running === change && (running = null)).catch(() => {});
  if (still) return void change.ready.catch(() => {});
  try {
    await change.ready;
  } catch {
    // Another press came first, or the page is hidden. The look is on either way.
    return mine === turn ? tell(1) : undefined;
  }
  const { frames, ms } = arrival(next, from.x, from.y, quick);
  root.animate(frames, { duration: ms, easing: "linear", pseudoElement: "::view-transition-new(root)" });
  if (!quick) setTimeout(() => mine === turn && settle(mine), ms * 0.86);
}

/** Where a press was, or nothing if it came from the keyboard. */
export const pressedAt = (e: { detail: number; clientX: number; clientY: number }): How["from"] => (e.detail ? { x: e.clientX, y: e.clientY } : undefined);

// ── the switcher on pages that are plain HTML ────────────────────────────────

/** Every button with a `data-wear` dresses the page. */
export function bindSwitchers(): void {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-wear]")];
  const mark = () => {
    const now = chosen();
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.wear === now));
    const more = document.querySelector<HTMLElement>("[data-more]");
    if (!more) return;
    document.querySelector<HTMLElement>("[data-unfold] i")!.dataset.look = worn();
    const hidden = isLook(now) && !lookOf(now).lead;
    more.toggleAttribute("data-on", hidden);
    more.querySelector("i")!.dataset.look = hidden ? now : "";
  };
  for (const b of buttons) {
    const id = b.dataset.wear as Choice;
    const fetch = () => id !== AUTO && void fetchFace(id);
    b.addEventListener("pointerenter", fetch);
    b.addEventListener("focus", fetch);
    b.addEventListener("click", (e) => void wear(id, { from: pressedAt(e) }));
  }
  onLook(mark);
  mark();
  fold();
}

/** Once somebody reads on, the switcher folds into the corner. A press opens it where they are, and it folds again as they go on. */
function fold(): void {
  const bar = document.querySelector<HTMLElement>(".looks")!;
  const more = document.querySelector<HTMLElement>("#more-looks")!;
  let opened: number | null = null;
  let last = scrollY;
  const set = () => {
    // On a narrow page it would stand on the words all the way down, so there it comes when somebody goes back up.
    if (Math.abs(scrollY - last) > 12) {
      root.classList.toggle("down", scrollY > last);
      last = scrollY;
    }
    if (opened !== null && Math.abs(scrollY - opened) > 200) opened = null;
    const reads = opened === null && scrollY > innerHeight * 0.55;
    // Not from under somebody's hands.
    if (reads && (more.matches(":popover-open") || bar.querySelector(":focus-visible"))) return;
    root.classList.toggle("folded", reads);
  };
  addEventListener("scroll", set, { passive: true });
  addEventListener("resize", set);
  more.addEventListener("toggle", set);
  document.querySelector("[data-unfold]")!.addEventListener("click", () => {
    opened = scrollY;
    set();
    (bar.querySelector<HTMLElement>("[aria-pressed=true]") ?? bar.querySelector<HTMLElement>("[data-on]") ?? bar.querySelector<HTMLElement>(`[data-wear="${worn()}"]`)!).focus({ preventScroll: true });
  });
  set();
}

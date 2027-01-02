// A year on a canvas. It is drawn when something about it changes and not otherwise, and
// not at all while it is out of sight. Whoever shows it says what should be seen; which
// picture that is, and what it is made of, comes from the look (src/lib/picture).

import { clamp } from "../lib/picture/pen";
import { drawPicture, type Drawn, type PictureYear, type Scene } from "../lib/picture";
import type { LookId } from "../lib/themes";
import { onLook, worn, type Edge } from "../web/looks";

export const calm = matchMedia("(prefers-reduced-motion: reduce)");

export interface Shown {
  canvas: HTMLCanvasElement;
  /** Change what is seen. What is left out stays as it is. */
  set(change: Partial<Scene>): void;
  year(y: PictureYear): void;
  scene(): Readonly<Scene>;
  /** Where the top of a day is, in pixels of the canvas. */
  at(day: number): { x: number; y: number };
  /** Called after every drawing. */
  after: (d: Drawn) => void;
}

/** `look` is for a picture that keeps its own look, whatever the page wears. */
export function show(canvas: HTMLCanvasElement, first: PictureYear, start: Scene, look?: LookId): Shown {
  const g = canvas.getContext("2d")!;
  let year = first;
  let scene = start;
  let [w, h] = [0, 0];
  let seen = false;
  let stale = true;
  let waiting = 0;
  let last: Drawn = { at: () => ({ x: 0, y: 0 }), k: 1 };

  const draw = () => {
    cancelAnimationFrame(waiting);
    waiting = 0;
    if (!w || !h) return;
    stale = false;
    g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    g.clearRect(0, 0, w, h);
    // A scrollbar can take so much of a wide window that its paper is as narrow as a phone's page, which the page is not.
    const wide = innerWidth > 820 && w > 800;
    last = drawPicture(g, look ?? worn(), year, w, h, wide ? { narrow: false, ...scene } : scene);
    shown.after(last);
  };
  const soon = () => {
    stale = true;
    if (seen) waiting ||= requestAnimationFrame(draw);
  };
  const shown: Shown = {
    set(change) {
      // Scrolling asks many times for what is there already.
      if (Object.entries(change).every(([k, v]) => Object.is(scene[k as keyof Scene], v))) return;
      scene = { ...scene, ...change };
      soon();
    },
    year(y) {
      year = y;
      soon();
    },
    scene: () => scene,
    canvas,
    at: (day) => last.at(day),
    after: () => {},
  };
  new ResizeObserver(([e]) => {
    const box = e.contentRect;
    if (Math.round(box.width) === w && Math.round(box.height) === h) return;
    [w, h] = [Math.round(box.width), Math.round(box.height)];
    const dense = Math.min(devicePixelRatio || 1, 2);
    [canvas.width, canvas.height] = [w * dense, h * dense];
    draw();
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (seen && stale) soon();
  }, { rootMargin: "120px" }).observe(canvas);
  // In the same breath as the look changes, so that the new page is never seen with the old picture.
  if (!look) onLook((_, settle) => {
    scene = { ...scene, settle, lines: settle };
    stale = true;
    if (seen) draw();
  });
  // The months are written in the page's own type.
  void document.fonts.ready.then(soon);
  return shown;
}

/** Where the words of scene 2 pass over the city and do not stand above it (style.ts). */
export const passes = matchMedia("(max-width:820px),(max-height:640px)");
/** Where the words of a scene end, so that the city can stay below them. */
export function under(say: HTMLElement): number {
  const low = innerHeight <= 620;
  if (say.closest(".end")) return say.offsetHeight + 12 + (low || innerWidth <= 820 ? say.offsetTop : 0);
  if (low || (say.closest(".yours") && passes.matches)) return innerHeight * 0.48;
  return say.offsetHeight + 12;
}
/** Beside the first headline a wide page has room for towers. */
export const besideFirst = () => (innerWidth > 820 && innerHeight > 800 ? 1 : 0);

/** Run something from 0 to 1. At once where less motion is asked for. Says how to stop it. */
export function play(ms: number, paint: (t: number) => void, done?: () => void): () => void {
  let id = 0;
  if (calm.matches) {
    paint(1);
    done?.();
    return () => {};
  }
  let from = 0;
  const step = (now: number) => {
    from ||= now;
    const t = clamp((now - from) / ms);
    paint(t);
    if (t < 1) id = requestAnimationFrame(step);
    else done?.();
  };
  paint(0);
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}

/** The year is built from its first week to its last, then whoever stands on it arrives. */
export function build(s: Shown, ms = 1700): () => void {
  return play(ms, (t) => s.set({ grow: clamp(t / 0.82) ** 0.9, settle: clamp((t - 0.72) / 0.28), lines: 1, walker: t < 0.86 ? null : undefined }));
}

/** The edges that looks arrive with are made of this year: its weeks, and its busiest hours. */
export function edgeOf(y: PictureYear): Edge {
  const weeks: number[] = [];
  y.days.forEach((d, i) => (weeks[Math.floor(i / 7)] = (weeks[Math.floor(i / 7)] ?? 0) + (d?.t ?? 0)));
  const hours = Array.from({ length: 24 }, (_, h) => y.days.filter((d) => (d?.hours ?? 0) & (1 << h)).length);
  const part = (list: number[]) => list.map((n) => n / (Math.max(...list) || 1));
  return { weeks: part(weeks), hours: part(hours) };
}

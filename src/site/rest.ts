// Scenes 5 to 8 and 10: the test address, the table, the nine small cities, the posters
// and the walk to the end of the year.

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

import type { Scene } from "../lib/picture";
import { isLook, lookOf, type LookId } from "../lib/themes";
import { build, calm, show, under, type Shown } from "./picture";
import { onYear, year } from "./year";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = (s: string) => $<HTMLCanvasElement>(`${s} canvas`);

/** Every picture follows whoever's year is shown. */
function of(c: HTMLCanvasElement, scene: Scene, look?: LookId): Shown {
  const s = show(c, year(), scene, look);
  onYear((y) => s.year(y));
  return s;
}

export function rest(): void {
  serve();
  models();
  looks();
  post();
  walk();
}

/** A light goes over the roofs to a window, and the answer comes back in it. */
function serve(): void {
  const wire = $(".wire");
  const light = $(".light");
  const text = $("[data-answer]");
  const whole = text.textContent;
  const said = $(".window");
  // Where the light ends, the answer opens. Nothing waits there empty.
  if (!calm.matches) gsap.set(said, { autoAlpha: 0 });
  const city = of(canvas(".wire"), { stage: "fill", wire: true, near: innerWidth <= 820, walker: null, months: false });
  let going: gsap.core.Timeline | null = null;
  const run = () => {
    going?.kill();
    if (calm.matches) return;
    const win = said.getBoundingClientRect();
    const box = wire.getBoundingClientRect();
    const end = { x: win.left - box.left + Math.min(40, win.width / 2), y: win.bottom - box.top };
    const days = year().days.length;
    // Over the tallest of each week or so, like a wire from roof to roof.
    const path = [{ x: -20, y: box.height * 0.72 }];
    for (let i = 3; i < days - 3; i += 6) {
      const near = Array.from({ length: 7 }, (_, j) => city.at(i - 3 + j));
      const roof = near.reduce((a, b) => (b.y < a.y ? b : a));
      if (roof.x > path.at(-1)!.x + 6 && roof.x < end.x - 10) path.push({ x: roof.x, y: Math.max(10, roof.y - 10) });
    }
    path.push(end);
    const along = path.map((p, i) => (i ? Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0));
    const sum = along.reduce<number[]>((all, d) => [...all, (all.at(-1) ?? 0) + d], []);
    const go = { s: 0 };
    going = gsap.timeline();
    going
      .set(said, { autoAlpha: 0 })
      .set(light, { autoAlpha: 1, scale: 1 })
      .to(go, {
        s: sum.at(-1)!,
        duration: 1.5,
        ease: "power2.inOut",
        onUpdate: () => {
          const i = Math.max(1, sum.findIndex((v) => v >= go.s));
          const t = (go.s - sum[i - 1]) / (sum[i] - sum[i - 1] || 1);
          gsap.set(light, { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, y: path[i - 1].y + (path[i].y - path[i - 1].y) * t });
        },
      })
      .add(() => void (text.textContent = ""))
      .set(said, { autoAlpha: 1 })
      .fromTo(said, { clipPath: "inset(70% 86% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.35, ease: "power4.out" })
      .to(light, { scale: 0, autoAlpha: 0, duration: 0.2, ease: "power2.in" }, "<");
    const words = whole.split(/(?<= )/);
    words.forEach((_, i) => going!.add(() => void (text.textContent = words.slice(0, i + 1).join("")), i ? "+=0.07" : ">-0.1"));
  };
  $("[data-run]").addEventListener("click", run);
  if (!calm.matches) ScrollTrigger.create({ trigger: ".wire", start: "top 70%", once: true, onEnter: run });
}

function models(): void {
  const small = matchMedia("(max-width: 820px)");
  const wide = () => ({ near: small.matches, foot: small.matches ? 0 : 64 });
  const city = of(canvas(".spent"), { stage: "fill", ...wide(), walker: null, model: -1 });
  small.addEventListener("change", () => city.set(wide()));
  const rows = $("[data-rows]");
  const choose = (i: number) => {
    for (const b of rows.querySelectorAll<HTMLElement>("[data-model]")) b.setAttribute("aria-pressed", String(Number(b.dataset.model) === i));
    // On a phone the city goes to the day that model did most.
    const most = (d: ReturnType<typeof year>["days"][number]) => d?.by?.[i] ?? 0;
    city.set({ model: i, focus: i < 0 ? undefined : year().days.reduce((best, d, day, all) => (most(d) > most(all[best]) ? day : best), 0) });
  };
  rows.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-model]");
    if (b) choose(b.getAttribute("aria-pressed") === "true" ? -1 : Number(b.dataset.model));
  });
  // The first model is chosen as the table comes into view, which shows what choosing does.
  let touched = false;
  rows.addEventListener("click", () => (touched = true));
  const begin = () => void (touched || choose(0));
  onYear(() => choose(touched || calm.matches ? 0 : -1));
  if (!calm.matches) ScrollTrigger.create({ trigger: ".spent .table", start: "top 55%", once: true, onEnter: begin });
  const all = $<HTMLButtonElement>("[data-all]");
  const table = rows.closest("table")!;
  const word = () => {
    const open = table.classList.contains("all");
    all.setAttribute("aria-expanded", String(open));
    all.textContent = open ? "Show fewer" : `Show all ${rows.querySelectorAll("[data-model]").length - 1} models`;
  };
  all.addEventListener("click", () => {
    table.classList.toggle("all");
    word();
    ScrollTrigger.refresh();
  });
  onYear(word);
}

function looks(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>(".nine [data-wear]")) {
    const id = b.dataset.wear;
    if (!isLook(id)) continue;
    const s = of(b.querySelector("canvas")!, { stage: lookOf(id).picture === "city" ? "hero" : "fill", months: false, grow: calm.matches ? 1 : 0 }, id);
    if (!calm.matches) ScrollTrigger.create({ trigger: b, start: "top 88%", once: true, onEnter: () => void build(s, 1300) });
  }
}

/** The disc plays the year, a moment for each day, and only when it is asked to. */
function post(): void {
  const b = $<HTMLButtonElement>("[data-play]");
  b.addEventListener("click", () => void import("./sound").then((s) => s.toggle(b)));
}

/** To the last day of the year, as far as the page has been scrolled. */
function walk(): void {
  const say = $(".end .say");
  const s = of(canvas(".end"), { stage: "hero", foot: 40, top: under(say) });
  addEventListener("resize", () => s.set({ top: under(say) }));
  onYear((y) => s.set({ walker: y.days.length - 1, focus: y.days.length - 1 }));
  if (calm.matches) return;
  onYear((y) => {
    ScrollTrigger.getById("walk")?.kill();
    const last = y.days.length - 1;
    ScrollTrigger.create({ id: "walk", trigger: ".end", start: "top 65%", end: "bottom bottom", scrub: 0.4, onUpdate: (t) => s.set({ walker: t.progress * last, focus: last }) });
    s.set({ walker: 0 });
  });
}

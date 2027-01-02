// What moves with the page. GSAP's ScrollTrigger says where the page is, and nothing here
// touches the scroll wheel. Every scene is complete without this file: it is taken apart
// here and put together again, so whoever asks for less motion simply sees it whole.

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

import { asking } from "./asking";
import { besideFirst, calm, passes, under, type Shown } from "./picture";
import { rest } from "./rest";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const $$ = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
/** cubic-bezier(.23,1,.32,1) for arriving and (.77,0,.175,1) for moving, as GSAP has them. */
const OUT = "power4.out";
const MOVE = "power4.inOut";

export function start(sky: Shown): void {
  gsap.registerPlugin(ScrollTrigger);
  // On a phone the bar with the address comes and goes, and nothing should jump for it.
  ScrollTrigger.config({ ignoreMobileResize: true });
  const ask = asking(sky, () => room(between));
  rest();
  if (calm.matches) return ask.finished();

  // Words come over the city only once they have room above it.
  const [first, yours] = [$(".first .say"), $(".yours .say")];
  for (const say of passes.matches ? [$(".asked .say")] : [yours, $(".asked .say")])
    gsap.fromTo(say, { opacity: 0 }, { opacity: 1, ease: "none", scrollTrigger: { trigger: say, start: "top 34%", end: "top 12%", scrub: true } });
  // On a phone the words pass in front of the city. It stands small behind them, and grows with the room they leave.
  const passing = passes.matches;
  const between = ScrollTrigger.create({ trigger: yours, ...(passing ? { start: "bottom bottom", end: "bottom 46%" } : { start: "top 90%", end: "top top" }), onUpdate: room, onLeaveBack: room });
  function room({ progress: t }: ScrollTrigger): void {
    if (!passing) sky.set({ top: gsap.utils.interpolate(under(first), under(yours), t), beside: besideFirst() * (1 - t) });
    else sky.set({ top: t ? Math.min(0.8, gsap.utils.interpolate(1, 0.46, t) + 0.02) * innerHeight : under(first) });
  }
  ScrollTrigger.create({ trigger: "#ask", start: "top 18%", end: "bottom top", onEnter: ask.enter, onLeaveBack: ask.leave });

  gsap.matchMedia().add(
    { holds: "(min-width:1200px) and (min-height:740px)", flows: "(max-width:1199.98px), (max-height:739.98px)" },
    (m) => (m.conditions!.holds ? held() : flowing()),
  );
  // What is above can have changed its height since the page was measured: a face, or an opened answer.
  void document.fonts.ready.then(() => ScrollTrigger.refresh());
  for (const d of $$("details")) d.addEventListener("toggle", () => ScrollTrigger.refresh());
}

/** Scene 4 where there is room for it: one held picture, told by scrolling. */
function held(): void {
  const stage = $(".stage .carry");
  const slips = $$(".slips li");
  const rows = $$(".sheet>div");
  const [from, to, sheet, carrier, kept, bar] = [$("[data-from-win]"), $("[data-to-win]"), $("[data-sheet]"), $(".carrier"), $(".kept"), $("[data-bar]")];
  const box = (e: HTMLElement) => {
    const [a, b] = [e.getBoundingClientRect(), stage.getBoundingClientRect()];
    return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
  };
  const closed = "inset(0% 0% 100% 0%)";
  const open = "inset(0% 0% 0% 0%)";
  const t = gsap.timeline({ defaults: { ease: OUT, duration: 1 }, scrollTrigger: { trigger: ".pass", start: "top 50%", end: "bottom bottom", scrub: 0.5, invalidateOnRefresh: true } });
  const bottom = (e: HTMLElement) => $(".again").clientHeight - e.offsetTop - e.offsetHeight + 8;
  const unwritten = "inset(0% 100% 0% 0%)";
  // Hidden before the timeline, which shows them again each time it is measured anew.
  gsap.set([...slips, ...rows.slice(1).map((r) => r.querySelector("dd")), bar], { clipPath: unwritten });
  // Three times the same words, and they fall into one line. The first is typed while the page still moves.
  t.fromTo(slips, { clipPath: unwritten }, { clipPath: open, stagger: 0.6, duration: 0.7, ease: "power1.inOut" }, 0)
    .to(slips, { y: (_: number, e: HTMLElement) => bottom(e), x: (i: number, e: HTMLElement) => (1 - i) * (e.offsetWidth * 1.08), rotation: (i: number) => [-7, 2, 6][i], stagger: 0.12, ease: "power2.in", duration: 0.9 }, 2.9)
    .to(slips, { opacity: 0, duration: 0.12, ease: "none" }, 3.9)
    .fromTo(kept, { clipPath: "inset(0% 34% 0% 34%)", opacity: 0 }, { opacity: 1, duration: 0.12, ease: "none" }, 3.88)
    .to(kept, { clipPath: open, duration: 0.8 }, 3.95)
    // Then a session that stops, and what the next one has to know of it.
    .fromTo(from, { clipPath: closed }, { clipPath: open, duration: 0.8 }, 4.1)
    .fromTo(sheet, { clipPath: closed }, { clipPath: "inset(0% 0% 84% 0%)", duration: 0.6 }, 4.7);
  rows.forEach((row, i) => {
    const down = () => ((row.offsetTop + row.offsetHeight + 20) / sheet.offsetHeight) * 100;
    if (i) t.to(sheet, { clipPath: () => `inset(0% 0% ${Math.max(0, 100 - down())}% 0%)`, duration: 0.5 }, 4.8 + i * 0.5).fromTo(row.querySelector("dd")!, { clipPath: unwritten }, { clipPath: open, duration: 0.6, ease: "power2.out" }, 4.85 + i * 0.5);
  });
  // A key is covered the moment it is written.
  t.fromTo(bar, { clipPath: unwritten }, { clipPath: open, duration: 0.3, ease: MOVE }, 6.35);
  // The mascot takes a copy over.
  const way = () => {
    const [a, b] = [box(sheet), box(to)];
    const y = Math.min(a.h, $(".stage").clientHeight - 130) - 86;
    return { x0: a.x + a.w - 20, x1: b.x + b.w * 0.5 - 22, y };
  };
  t.fromTo(carrier, { autoAlpha: 0, x: () => way().x0, y: () => way().y + 20 }, { autoAlpha: 1, y: () => way().y, duration: 0.3 }, 8.7)
    .to(carrier, { x: () => way().x1, ease: "none", duration: 1.5 }, 9.1)
    .to(carrier, { y: () => way().y - 12, ease: "sine.inOut", duration: 0.15, repeat: 9, yoyo: true }, 9.1)
    .fromTo(to, { clipPath: closed }, { clipPath: "inset(0% 0% 62% 0%)", duration: 0.5 }, 9.3)
    .to(to, { clipPath: open, duration: 0.8 }, 10.7)
    .to(carrier, { autoAlpha: 0, duration: 0.25 }, 10.6)
    .to({}, { duration: 0.9 });
}

/** The same on a phone: one piece after the other, each where it stands. */
function flowing(): void {
  const once = (trigger: string) => ({ trigger, start: "top 78%", once: true });
  gsap.from(".slips li", { y: -60, clipPath: "inset(0% 0% 100% 0%)", duration: 0.55, ease: OUT, stagger: 0.16, scrollTrigger: once(".slips") });
  gsap.from(".kept", { clipPath: "inset(0% 50% 0% 50%)", duration: 0.5, ease: OUT, scrollTrigger: once(".kept") });
  gsap.from(".sheet>div", { clipPath: "inset(0% 100% 0% 0%)", duration: 0.5, ease: OUT, stagger: 0.13, scrollTrigger: once(".sheet") });
  gsap.from("[data-to-win]", { clipPath: "inset(0% 0% 100% 0%)", duration: 0.6, ease: OUT, scrollTrigger: once("[data-to-win]") });
}

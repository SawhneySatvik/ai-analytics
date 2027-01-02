// Scene 3: a question is typed, the camera goes to the day that holds the answer, and its
// building opens to show the exact words. What is asked and answered comes out of
// agentmon itself, run on Ana's invented sessions (src/lib/landing/said.json).

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

import { said, type SaidAnswer } from "../lib/landing/said";
import { dayIndex, dayName } from "../lib/landing/words";
import { calm, show, under, type Shown } from "./picture";
import { example, year } from "./year";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

/** `room` gives the city behind the room that the words leave it, wherever the page is by then. */
export function asking(behind: Shown, room: () => void) {
  const hold = $(".asked .hold");
  const card = $("[data-said]");
  const typed = $("[data-typed]");
  const also = $("[data-also]");
  const next = $<HTMLButtonElement>("[data-next]");
  const say = $(".asked .say");
  const box = $(".asked .typed");
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-question]")];
  const sky = calm.matches ? show($<HTMLCanvasElement>(".asked .own"), example, { stage: "hero", foot: 78 }) : behind;
  let here = false;
  let q = 0;
  let n = 0;
  let going: gsap.core.Timeline | null = null;
  const day = (a: SaidAnswer) => dayIndex(example, a.date);
  const answer = () => said.asked[q].answers[n];

  /** The card stands on the building, wherever the camera has put it. */
  const place = () => {
    if (!here) return;
    const at = sky.at(day(answer()));
    // The city stands still while this part of the page is still on its way up.
    const ahead = sky.canvas.getBoundingClientRect().top - hold.getBoundingClientRect().top;
    const [w, h] = [card.offsetWidth, card.offsetHeight];
    const wide = innerWidth > 820;
    const highest = wide ? 20 : say.offsetTop + say.offsetHeight + 8;
    // Never over the question, and as near to its building as that allows.
    const clear = wide ? box.getBoundingClientRect().right - hold.getBoundingClientRect().left + 12 : 16;
    const left = Math.max(clear, Math.min(hold.clientWidth - w - 16, at.x - w * (wide ? 0.42 : 0.5)));
    const roof = at.y + ahead;
    const top = Math.max(highest, roof - h - (wide ? 40 : 18));
    card.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`;
    card.style.setProperty("--stem", `${Math.round(Math.max(18, Math.min(w - 18, at.x - left)))}px`);
    card.style.setProperty("--drop", `${Math.max(0, Math.round(roof - top - h))}px`);
    for (const name of also.children as HTMLCollectionOf<HTMLElement>) {
      const to = sky.at(Number(name.dataset.day));
      const y = to.y + ahead - 34;
      name.hidden = to.x < 20 || to.x > innerWidth - 20 || (y < top + h + 4 && to.x > left - 30 && to.x < left + w + 30);
      name.style.transform = `translate(${Math.round(to.x)}px,${Math.round(y)}px) translate(-50%)`;
    }
  };
  const after = sky.after;
  sky.after = (d) => (after(d), place());

  const write = () => {
    const a = answer();
    const all = said.asked[q].answers.length;
    $("[data-who]").textContent = a.who;
    $("[data-of]").textContent = a.question ? `“${a.question}”` : "";
    $("[data-of]").hidden = !a.question;
    $("[data-quote]").textContent = a.quote;
    $("[data-source]").textContent = a.source;
    next.textContent = `Next answer (${n + 1} of ${all})`;
    next.hidden = all < 2;
    // The other days that light up say which they are.
    also.replaceChildren(...said.asked[q].answers.filter((_, i) => i !== n).map((other) => {
      const name = document.createElement("span");
      name.dataset.day = String(day(other));
      name.textContent = dayName(example, day(other));
      return name;
    }));
  };
  const mark = () => buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === q)));
  const anchor = () => (innerWidth > 820 ? [0.72, 0.96] as const : [0.5, 1.05] as const);
  /** How near the camera goes. On a phone the whole building has to fit under the answer. */
  const closer = () => (innerWidth > 820 ? 1.25 : gsap.utils.clamp(0.4, 1.25, (innerHeight - 540) / 240));
  /** On a phone the headline goes up with the page, and leaves its room to the answer. */
  let gone = 0;
  const lift = () => {
    gone = calm.matches || innerWidth > 820 ? 0 : Math.max(0, say.offsetTop + typed.offsetTop - 14);
    hold.parentElement!.style.setProperty("--lift", `${gone}px`);
  };
  /** Where the picture can begin: under the words, and on a phone under the answer too. */
  const words = () => under(say) - gone + (innerWidth > 820 ? 0 : card.offsetHeight + 12);
  lift();
  ScrollTrigger.addEventListener("refreshInit", lift);
  addEventListener("scroll", place, { passive: true });

  /** Go to an answer: from the whole city, or from the building before it. */
  function visit(t: gsap.core.Timeline, from?: number): void {
    const to = day(answer());
    const glow = said.asked[q].answers.map(day);
    const cam = { zoom: sky.scene().zoom ?? 0, dim: sky.scene().dim ?? 0, top: sky.scene().top ?? 0, go: 0 };
    sky.set({ walker: null, glow, closer: closer(), anchor: anchor(), focus: to, from: from === undefined ? undefined : [from, 0] });
    t.to(cam, {
      zoom: 1,
      dim: 1,
      top: words(),
      go: 1,
      duration: 0.95,
      ease: "power3.inOut",
      onUpdate: () => sky.set({ zoom: cam.zoom, dim: cam.dim, top: cam.top, from: from === undefined ? undefined : [from, cam.go] }),
    });
    t.add(() => {
      write();
      card.classList.add("open");
      place();
      if (held && document.activeElement === document.body) next.focus({ preventScroll: true });
      held = false;
      const stem = card.style.getPropertyValue("--stem");
      const corner = getComputedStyle(card).borderTopLeftRadius;
      gsap.fromTo(card, { clipPath: `inset(100% calc(100% - ${stem} - 12px) 0px calc(${stem} - 12px) round ${corner})` }, { clipPath: `inset(0px 0px 0px 0px round ${corner})`, duration: 0.5, ease: "power4.out", onComplete: () => gsap.set(card, { clearProps: "clipPath" }) });
    }, "-=0.12");
  }
  const close = () => card.classList.remove("open");
  let held = false;

  function ask(i: number): void {
    going?.kill();
    [q, n] = [i, 0];
    mark();
    close();
    const text = said.asked[q].question;
    if (calm.matches) return finished();
    typed.textContent = "";
    typed.classList.add("on");
    const at = { n: 0 };
    going = gsap.timeline();
    going.to(at, { n: text.length, duration: text.length * 0.028, ease: "none", onUpdate: () => void (typed.textContent = text.slice(0, Math.round(at.n))) }, 0.15);
    going.add(() => typed.classList.remove("on"), "+=0.1");
    visit(going);
  }

  /** As it stands at the end, at once. */
  function finished(): void {
    here = true;
    typed.textContent = said.asked[q].question;
    sky.set({ walker: null, top: words(), glow: said.asked[q].answers.map(day), anchor: anchor(), focus: day(answer()), zoom: 1, closer: closer(), dim: 1 });
    write();
    card.classList.add("open");
    place();
  }

  buttons.forEach((b, i) => b.addEventListener("click", () => ask(i)));
  next.addEventListener("click", () => {
    // It goes away with the card, and comes back with it.
    held = document.activeElement === next;
    const from = day(answer());
    n = (n + 1) % said.asked[q].answers.length;
    if (calm.matches) return finished();
    going?.kill();
    close();
    going = gsap.timeline();
    visit(going, from);
  });

  return {
    finished,
    enter(): void {
      if (here) return;
      here = true;
      if (year() !== example) sky.year(example);
      sky.set({ grow: 1, settle: 1, lines: 1 });
      ask(q);
    },
    leave(): void {
      if (!here) return;
      here = false;
      going?.kill();
      close();
      const cam = { zoom: sky.scene().zoom ?? 0, dim: sky.scene().dim ?? 0 };
      going = gsap.timeline().to(cam, {
        zoom: 0,
        dim: 0,
        duration: 0.6,
        ease: "power3.inOut",
        onUpdate: () => sky.set({ zoom: cam.zoom, dim: cam.dim }),
        onComplete: () => {
          sky.set({ glow: undefined, walker: undefined, focus: undefined, from: undefined });
          room();
          if (year() !== example) sky.year(year());
        },
      });
    },
  };
}

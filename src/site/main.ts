// The front page's first script: the looks, the city of the first scene, and every control
// that has to answer at once. What moves with the page comes after it (scenes.ts), and
// what reads a folder only when somebody wants to open one (yours.ts).

import { handedOver } from "../lib/browser/collect";
import { fmtCompact } from "../lib/format";
import { dayText, modelRows, nameOf, sumOf, type AgentId } from "../lib/landing/words";
import { busiest } from "../lib/picture/year";
import { setEdge } from "../web/looks";
import { startPage } from "./page";
import { besideFirst, build, calm, edgeOf, show, under, type Shown } from "./picture";
import { howToRead } from "../lib/share/picture";
import { example, hasOwn, onOwn, onYear, showYear, who, year, type Who } from "./year";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const $$ = <T extends HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];

startPage();
// Before the page is laid out below, so that nothing in sight moves when the rest arrives.
if (!calm.matches) document.documentElement.classList.add("moves");

/** The switcher lies over the lower edge of the city. */
const FOOT = 78;
const sky = show($<HTMLCanvasElement>("#sky"), example, { stage: "hero", grow: 0, foot: FOOT, walker: null });
/** With less motion every scene has a picture of its own, since none of them holds still behind the others. */
const mine = calm.matches ? show($<HTMLCanvasElement>(".yours .own"), example, { stage: "hero", foot: FOOT }) : sky;

/** Where a scene's words end is the same in every look, and changes only with the window. */
const fit = () => {
  if (scrollY < innerHeight / 2 || calm.matches) sky.set({ top: under($(".first .say")), beside: besideFirst() });
  if (mine !== sky) mine.set({ top: under($(".yours .say")) });
};
fit();
addEventListener("resize", fit);

// ── which two agents ─────────────────────────────────────────────────────────

const pair = { from: "claude" as AgentId, to: "codex" as AgentId };
const pairs = new Set<(p: typeof pair) => void>();
const onPair = (f: (p: typeof pair) => void) => void (pairs.add(f), f(pair));
for (const s of $$<HTMLSelectElement>("[data-pick]"))
  s.addEventListener("change", () => {
    const end = s.dataset.pick as "from" | "to";
    const other = end === "from" ? "to" : "from";
    const was = pair[end];
    pair[end] = s.value as AgentId;
    // Handing over to the same agent is starting again, so the two change places.
    if (pair[other] === pair[end]) pair[other] = was;
    for (const f of pairs) f(pair);
  });
onPair((p) => {
  for (const end of ["from", "to"] as const) {
    for (const e of $$(`[data-${end}]`)) e.textContent = nameOf(p[end]);
    $<HTMLSelectElement>(`[data-pick=${end}]`).value = p[end];
  }
  $("#to-command").lastChild!.textContent = ` ${p.to}`;
  // The brief names whoever it is from. The rest of it is the same (test/landing.test.ts).
  $("[data-brief-from]").textContent = $("[data-brief-from]").textContent!.replace(/^\[\w+/, `[${p.from}`);
});
// A browser may put back what was chosen before a reload, and the words have to agree with it.
addEventListener("pageshow", () => {
  pairs.forEach((f) => f(pair));
  settle();
});

// ── whose year ───────────────────────────────────────────────────────────────

const day = $<HTMLInputElement>("#day");
const NAME: Record<Who, string> = { ana: "An invented example, Ana’s year:", mia: "An invented example, Mia’s six weeks:", kai: "An invented example, Kai’s very large year:", own: "Your year:" };
const OWNER: Record<Who, string> = { ana: "Ana’s invented year", mia: "Mia’s invented year", kai: "Kai’s invented year", own: "Your year" };

let at = 0;
/** The controls say what is on the page. */
function settle(): void {
  for (const r of $$<HTMLInputElement>("[name=who]")) r.checked = r.value === who();
  day.max = String(year().days.length - 1);
  day.value = String(at);
  const text = dayText(year(), at);
  $("[data-day]").textContent = text;
  day.setAttribute("aria-valuetext", text);
}
const walk = (i: number) => {
  at = i;
  mine.set({ walker: i, focus: i });
  settle();
};
day.addEventListener("input", () => walk(day.valueAsNumber));

onOwn(() => {
  for (const e of $$("[data-more-of],[data-forget],[data-own]")) e.hidden = !hasOwn();
  for (const e of $$(".yours [data-open],[data-promise]")) e.hidden = hasOwn();
});

let first = true;
const stops = new Map<Shown, () => void>();
onYear((y, id, rising) => {
  setEdge(edgeOf(y));
  $("[data-whose]").textContent = NAME[id];
  $("[data-sum]").textContent = sumOf(y) + (y.reported ? `, ${fmtCompact(y.reported)} of them reported by Claude Code` : "");
  $("[data-table-of]").textContent = OWNER[id];
  $("#sky").setAttribute("aria-label", `${OWNER[id]}, day by day: ${sumOf(y)}`);
  if (!first) $("[data-how]").innerHTML = howToRead(y);
  at = busiest(y);
  settle();
  if (!first) $("[data-rows]").innerHTML = modelRows(y);
  $("[data-all]").hidden = y.models.length <= 6;
  for (const s of new Set<Shown>([sky, mine])) {
    // The question is asked of the invented example. When its scene is left, the city is this year's again (asking.ts).
    if (sky.scene().glow && s === sky) continue;
    s.year(y);
    // While a folder is read its buildings rise by themselves, and nobody stands on a day that may not stay the busiest.
    if (rising) s.set({ focus: undefined, grow: 1, settle: 1, lines: 1, walker: null });
    else {
      s.set({ focus: undefined, grow: 0 });
      stops.get(s)?.();
      stops.set(s, build(s, first ? 1900 : 1200));
    }
  }
  first = false;
});
$("[data-people]").addEventListener("change", (e) => void showYear((e.target as HTMLInputElement).value as Who));

// ── a folder of their own ────────────────────────────────────────────────────

const yours = () => import("./yours");
/** The same question as in the page's style, where the words on the button are chosen. */
const away = matchMedia("(hover: none) and (pointer: coarse)").matches;
async function sendOn(a: HTMLElement): Promise<void> {
  const url = `${location.origin}/`;
  if (navigator.share) return navigator.share({ url }).catch(() => {});
  const text = a.querySelector(".away")!;
  text.textContent = (await navigator.clipboard?.writeText(url).then(() => "Link copied", () => null)) ?? location.host;
}
for (const a of $$("[data-open]")) {
  a.setAttribute("role", "button");
  a.addEventListener("keydown", (e) => e.key === " " && (e.preventDefault(), a.click()));
  if (away) {
    a.addEventListener("click", (e) => (e.preventDefault(), void sendOn(a)));
    continue;
  }
  // Loaded before it is pressed: a browser opens its folder window only straight from a press.
  for (const hint of ["pointerenter", "focus", "touchstart"]) a.addEventListener(hint, yours, { once: true, passive: true });
  a.addEventListener("click", (e) => {
    e.preventDefault();
    void yours().then((y) => y.open());
  });
}
const holdsFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
addEventListener("dragover", (e) => {
  if (!holdsFiles(e)) return;
  e.preventDefault();
  void yours();
  $("[data-dropping]").hidden = false;
});
addEventListener("dragleave", (e) => !e.relatedTarget && ($("[data-dropping]").hidden = true));
addEventListener("drop", (e) => {
  if (!holdsFiles(e)) return;
  e.preventDefault();
  $("[data-dropping]").hidden = true;
  // What was dropped can only be asked for now, and not once the script has come.
  const dropped = handedOver(e.dataTransfer!);
  void yours().then((y) => y.drop(dropped));
});

// ── the rest ─────────────────────────────────────────────────────────────────

const idle = (f: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 300));
idle(() => {
  void import("./scenes").then((s) => s.start(sky));
  // Somebody who has been here before finds their own city.
  void indexedDB.databases?.().then((all) => all.some((d) => d.name === "agentmon") && void yours().then((y) => y.again()), () => {});
});

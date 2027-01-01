// The visitor's own year on the front page. The folder is opened, read and kept by the
// same code as on the dashboard (src/web/hosted.ts), so what is counted here is there too.

import type { handedOver } from "../lib/browser/collect";
import { CLOSED, type Finding } from "../lib/browser/finding";
import { fmtBytes, fmtNum } from "../lib/format";
import { escapeXml as esc } from "../lib/cards/frame";
import { pictureOf, pictureSoFar } from "../lib/picture/from";
import type { PictureYear } from "../lib/picture/year";
import { parsePeriod } from "../lib/tokenYear/period";
import type { Snapshot } from "../lib/types";
import { chooseFolder, forget, readDropped, readFiles, start, stop, supportsPicker } from "../web/hosted";
import { FOLDER, HIDDEN, STEPS, THEN, where } from "../web/places";
import { current, set, subscribe } from "../web/state";
import { calm } from "./picture";
import { showYear, who } from "./year";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const opener = $<HTMLDialogElement>("#opener");
const upload = $<HTMLInputElement>("[data-upload]");
upload.setAttribute("webkitdirectory", "");

/** The year a Token Year would be about, or the last one there is anything from. */
function yearIn(snap: Snapshot): PictureYear {
  const y = pictureOf(snap);
  if (y.active) return y;
  const last = Math.max(0, ...snap.messages.map((m) => new Date(m.ts).getFullYear()));
  const period = last ? parsePeriod(String(last)) : null;
  return period ? pictureOf(snap, period) : y;
}

// ── while it is read ─────────────────────────────────────────────────────────

/** Days on their way to what they add up to, so that a building rises and does not appear. */
let shown = new Map<string, [number, number]>();
let frame = 0;
function rise(): void {
  frame = 0;
  const days = current().reading?.days;
  if (!days?.size) return;
  let moving = false;
  for (const [date, [t, late]] of days) {
    const [a, b] = shown.get(date) ?? [0, 0];
    const near = calm.matches || t - a < t / 300;
    if (!near) moving = true;
    shown.set(date, near ? [t, late] : [a + (t - a) * 0.16, b + (late - b) * 0.16]);
  }
  void showYear("own", pictureSoFar(shown), true);
  if (moving) frame = requestAnimationFrame(rise);
}

const box = $("[data-reading]");
const bar = box.querySelector("progress")!;
let was: unknown = null;
subscribe(() => {
  const { reading, finding, snap } = current();
  box.hidden = !reading;
  if (reading) {
    opener.close();
    if (reading.total) bar.value = reading.bytes / reading.total;
    else bar.removeAttribute("value");
    const text = !reading.total ? `Looking through ${reading.name}` : reading.files === reading.of ? `Adding up ${fmtNum(reading.of)} logs` : `Reading ${reading.name}: ${fmtBytes(reading.bytes)} of ${fmtBytes(reading.total)}`;
    if ($("[data-far]").textContent !== text) $("[data-far]").textContent = text;
    frame ||= requestAnimationFrame(rise);
  } else {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  found(finding);
  if (snap === was) return;
  was = snap;
  shown = new Map();
  void showYear(snap ? "own" : "ana", snap ? yearIn(snap) : undefined);
});

/** Every try that does not end in a city ends in a sentence, and the sentence is where the button was. */
function found(f: Finding | null): void {
  const text = f ? `<p><b>${esc(f.said)}</b> ${esc(f.next)}</p>${f.show === "command" ? "<p><code>npx agentmon@latest web</code></p>" : ""}` : "";
  const at = $("[data-found]");
  if (at.innerHTML === text) return;
  at.innerHTML = text;
  if (!f || f.quiet) return;
  // Whatever had been built of it goes back to what was there before.
  if (who() === "own" && !current().snap) void showYear("ana");
  if (!opener.open) opener.showModal();
}

const look = () => $("#year").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "start" });

// ── opening it ───────────────────────────────────────────────────────────────

$("[data-steps]").innerHTML = `<p>${HIDDEN ? "The folder is hidden. " : ""}The button copies its path. In the window that opens, ${STEPS.length ? "press:" : "go to it."}</p>${STEPS.length ? `<ol>${STEPS.map((s) => `<li><span>${s.keys.map((k) => `<kbd>${k}</kbd>`).join("")}</span> ${s.does}</li>`).join("")}</ol>` : ""}${THEN ? `<p>${THEN}</p>` : ""}`;

for (const b of opener.querySelectorAll<HTMLButtonElement>("[data-folder]"))
  b.addEventListener("click", async () => {
    set({ finding: null });
    // The path has to be copied before the window opens, and a file field only opens straight from a press.
    const copied = navigator.clipboard?.writeText(where(FOLDER[b.dataset.folder as "claude" | "codex"])).catch(() => {});
    if (!supportsPicker()) return upload.click();
    await copied;
    await chooseFolder();
  });
upload.addEventListener("change", () => {
  void readFiles([...upload.files!]);
  upload.value = "";
});
upload.addEventListener("cancel", () => set({ finding: CLOSED }));
opener.addEventListener("click", (e) => e.target === opener && opener.close());
$("[data-stop]").addEventListener("click", () => {
  stop();
  if (!current().snap) void showYear("ana");
});
$("[data-forget]").addEventListener("click", () => void forget());

/** What this browser counted earlier. Asked for once, before anything is added to it. */
const before = start(false);

export async function open(): Promise<void> {
  await before;
  set({ finding: null });
  opener.showModal();
}
export async function drop(dropped: ReturnType<typeof handedOver>): Promise<void> {
  await before;
  const reading = readDropped(dropped);
  look();
  await reading;
}
export const again = () => before;

let busy = false;
subscribe(() => {
  const now = !!current().reading;
  if (now && !busy) look();
  busy = now;
});

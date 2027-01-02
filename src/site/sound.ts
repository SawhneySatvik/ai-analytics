// Ana's year as music, for the record on the front page. A moment for each day and a note
// for each hour there was work, low at midnight and high in the evening. Nothing sounds
// until the button is pressed, and a press stops it.

import { DISC, drawDisc } from "../lib/picture/roll";
import { calm } from "./picture";
import { example } from "./year";

/** One day. A whole year takes about half a minute. */
const DAY = 0.085;
/** Five notes that go together, over nearly five octaves for the 24 hours. */
const SCALE = [0, 3, 5, 7, 10];
const pitch = (hour: number) => 98 * 2 ** ((Math.floor(hour / 5) * 12 + SCALE[hour % 5]) / 12);

let sound: AudioContext | null = null;
let timer = 0;
let frame = 0;

function draw(canvas: HTMLCanvasElement, day: number): void {
  const k = canvas.width / 1080;
  const g = canvas.getContext("2d")!;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, 1080, 1350);
  // The same place as on the poster underneath (discCard).
  const [x, y, r] = [540, 785, 385];
  const disc = { year: example, x, y, r: r + 1, ...DISC };
  drawDisc(g, { ...disc, turn: calm.matches ? 0 : -(day / example.days.length) * 2 * Math.PI });
  g.fillStyle = DISC.label;
  g.beginPath();
  g.arc(x, y, r * 0.34, 0, 7);
  g.fill();
  g.fillStyle = DISC.disc;
  g.font = `640 ${r * 0.11}px Onest, sans-serif`;
  g.textAlign = "center";
  const date = new Date(2026, 0, 1 + Math.floor(day), 12);
  g.fillText(new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(date), x, y + r * 0.04);
  // The needle stands still at the top, and the year turns under it.
  g.fillStyle = DISC.label;
  const a = calm.matches ? (day / example.days.length) * 2 * Math.PI - Math.PI / 2 : -Math.PI / 2;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.fillRect(r * 0.4, -3, r * 0.56, 6);
  g.restore();
}

function stop(button: HTMLButtonElement, canvas: HTMLCanvasElement): void {
  clearInterval(timer);
  cancelAnimationFrame(frame);
  void sound?.close();
  sound = null;
  canvas.hidden = true;
  button.setAttribute("aria-pressed", "false");
  button.textContent = "Play it";
}

export function toggle(button: HTMLButtonElement): void {
  const canvas = button.closest("figure")!.querySelector("canvas")!;
  if (sound) return stop(button, canvas);
  const ctx = (sound = new AudioContext());
  const out = ctx.createDynamicsCompressor();
  const volume = ctx.createGain();
  volume.gain.value = 0.5;
  out.connect(volume).connect(ctx.destination);
  const from = ctx.currentTime + 0.12;
  let next = 0;
  /** Notes are handed over a moment before they sound, so that a busy page does not make them late. */
  const ahead = () => {
    for (; next < example.days.length && from + next * DAY < ctx.currentTime + 0.3; next++) {
      const d = example.days[next];
      if (!d?.hours) continue;
      const at = from + next * DAY;
      const loud = 0.03 + 0.1 * (d.t / example.most);
      for (let h = 0; h < 24; h++) {
        if (!(d.hours & (1 << h))) continue;
        const [note, gain] = [ctx.createOscillator(), ctx.createGain()];
        note.type = "triangle";
        note.frequency.value = pitch(h);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(loud, at + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0006, at + 0.42);
        note.connect(gain).connect(out);
        note.start(at);
        note.stop(at + 0.44);
      }
    }
  };
  ahead();
  timer = window.setInterval(ahead, 90);
  const wide = canvas.parentElement!.clientWidth * Math.min(devicePixelRatio || 1, 2);
  [canvas.width, canvas.height] = [Math.round(wide), Math.round((wide * 1350) / 1080)];
  canvas.hidden = false;
  button.setAttribute("aria-pressed", "true");
  button.textContent = "Stop";
  const step = () => {
    const day = Math.max(0, (ctx.currentTime - from) / DAY);
    if (day >= example.days.length + 6) return stop(button, canvas);
    draw(canvas, Math.min(day, example.days.length - 1));
    frame = requestAnimationFrame(step);
  };
  step();
}

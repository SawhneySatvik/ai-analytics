// What the pictures are drawn with. On a page it is a canvas. On a card it is the small
// pen below, which takes the same strokes and writes them down as SVG, so that a poster
// and the page it came from cannot drift apart.

export type Pen = Pick<
  CanvasRenderingContext2D,
  "fillStyle" | "globalAlpha" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "fillRect" | "save" | "restore" | "translate" | "scale"
>;

const round = (v: number) => Math.round(v * 10) / 10;
const n = (v: number) => String(round(v)).replace(/^(-?)0\./, "$1.");
/** Two numbers in a path. A minus is a space already. */
const two = (x: number, y: number) => (y < 0 && n(y) !== "0" ? n(x) + n(y) : `${n(x)} ${n(y)}`);

/**
 * Strokes as SVG. Neighbors of one color are written as one shape. A city has thousands
 * of corners, so each is written as the step from the one before it, and a step straight
 * up or across as one number. Steps are between rounded places, so that they add up.
 */
export class SvgPen implements Pen {
  fillStyle: string | CanvasGradient | CanvasPattern = "#000";
  globalAlpha = 1;
  private path = "";
  private out = "";
  private open = { attrs: "", d: "" };
  private at = { x: 0, y: 0, k: 1 };
  private last = { x: 0, y: 0 };
  private start = { x: 0, y: 0 };
  private kept: { x: number; y: number; k: number; alpha: number }[] = [];

  beginPath() { this.path = ""; }
  moveTo(x: number, y: number) {
    const to = this.p(x, y);
    // A closed shape ends where it began, and the next one is a step from there.
    this.path += this.path.endsWith("z") ? `m${two(round(to.x - this.start.x), round(to.y - this.start.y))}` : `M${two(to.x, to.y)}`;
    this.start = this.last = to;
  }
  lineTo(x: number, y: number) {
    const to = this.p(x, y);
    const [dx, dy] = [round(to.x - this.last.x), round(to.y - this.last.y)];
    this.path += !dy ? `h${n(dx)}` : !dx ? `v${n(dy)}` : `l${two(dx, dy)}`;
    this.last = to;
  }
  closePath() {
    this.path += "z";
    this.last = this.start;
  }
  fill() { this.write(`fill="${String(this.fillStyle)}"${this.alpha()}`, this.path); }
  fillRect(x: number, y: number, w: number, h: number) {
    const { k } = this.at;
    this.write(`fill="${String(this.fillStyle)}"${this.alpha()}`, `M${two(this.at.x + x * k, this.at.y + y * k)}h${n(w * k)}v${n(h * k)}h${n(-w * k)}z`);
  }
  save() { this.kept.push({ ...this.at, alpha: this.globalAlpha }); }
  restore() {
    const was = this.kept.pop();
    if (!was) return;
    this.at = { x: was.x, y: was.y, k: was.k };
    this.globalAlpha = was.alpha;
  }
  translate(x: number, y: number) { this.at = { ...this.at, x: this.at.x + x * this.at.k, y: this.at.y + y * this.at.k }; }
  /** Pictures are never stretched one way only. */
  scale(x: number) { this.at = { ...this.at, k: this.at.k * x }; }

  done(): string {
    this.flush();
    return this.out;
  }
  private p(x: number, y: number) { return { x: round(this.at.x + x * this.at.k), y: round(this.at.y + y * this.at.k) }; }
  private alpha() { return this.globalAlpha < 1 ? ` opacity="${Math.round(this.globalAlpha * 100) / 100}"` : ""; }
  private write(attrs: string, d: string) {
    if (this.open.attrs !== attrs) {
      this.flush();
      this.open = { attrs, d: "" };
    }
    this.open.d += d;
  }
  private flush() {
    if (this.open.d) this.out += `<path ${this.open.attrs} d="${this.open.d}"/>`;
    this.open = { attrs: "", d: "" };
  }
}

// ── colors ───────────────────────────────────────────────────────────────────

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mixed = new Map<string, string>();
/** From one color toward another. Asked for the same few pairs in every frame, so they are kept. */
export function mix(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  const step = Math.round(Math.min(1, t) * 50);
  const key = `${a}${b}${step}`;
  let c = mixed.get(key);
  if (!c) {
    const [x, y] = [parts(a), parts(b)];
    c = `#${x.map((v, i) => Math.round(v + ((y[i] - v) * step) / 50).toString(16).padStart(2, "0")).join("")}`;
    if (mixed.size > 4000) mixed.clear();
    mixed.set(key, c);
  }
  return c;
}
export const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v));

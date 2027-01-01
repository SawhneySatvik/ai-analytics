// The nine looks. Everything that changes with a look lives here and nowhere else:
// colors, the headline's typeface, the corner, and what the city is built of. Every
// page writes its style from this file, the city is drawn from it, and
// test/themes.test.ts holds every pair that has to be read to its contrast.
//
// A look never changes where things are, what they say, or a number.

import FACES from "./faces.json";

export interface Colors {
  bg: string;
  /** Fields, menus and what lies on the page. */
  panel: string;
  /** Hairlines. */
  line: string;
  fg: string;
  muted: string;
  /** What is chosen, and links: dark or light enough to be read as text. Never decoration. */
  accent: string;
  onAccent: string;
  /** The look's one strong color, for the mascot, the busiest day and a chosen row. Not for text. */
  spot: string;
  onSpot: string;
  /** Bars that are not the chosen one. */
  rest: string;
  good: string;
  warn: string;
  bad: string;
}

/** What a building is made of. */
export interface Material {
  grid: string;
  front: string;
  side: string;
  roof: string;
  /** Windows, without and with someone at work after 8pm. No dark ones where there is only line. */
  dark: string | null;
  lit: string;
  /** The busiest day: front, side and roof. */
  hot: readonly [string, string, string];
  shadow?: string;
  stroke?: string;
  /** A second ink, printed slightly off: where it lies over the first, and over itself. */
  over?: readonly [string, string];
  /** The ground in front of the horizon. */
  ground?: string;
  /** A monster behind the city: front and side. */
  monster?: readonly [string, string];
}

export interface Head {
  face: keyof typeof FACES;
  /** Against Onest at the same size, so that a headline takes about the same room in every look. */
  size: number;
  track: number;
}

export type Picture = "city" | "creature" | "roll";

export interface Look {
  id: string;
  name: string;
  /** In sight in the switcher. The others are behind "More looks". */
  lead?: boolean;
  /** What it is, in a few words. */
  about: string;
  mode: "dark" | "light";
  colors: Colors;
  head: Head;
  /** The corner of a control, in pixels. */
  corner: number;
  picture: Picture;
  /** Hatch and Tune have a city too, for where a city has to be shown. */
  material: Material;
}

export const LOOKS = [
  {
    id: "model", name: "Model", lead: true, about: "An architect's white model", mode: "light", corner: 2, picture: "city",
    colors: { bg: "#DFE3E7", panel: "#EEF1F3", line: "#C3CAD1", fg: "#1B2329", muted: "#4B5862", accent: "#B72B19", onAccent: "#FFF6F2", spot: "#C8321F", onSpot: "#FFF6F2", rest: "#73808B", good: "#0B5F3C", warn: "#704200", bad: "#A01C14" },
    head: { face: "Hanken Grotesk", size: 1.06, track: -0.045 },
    material: { grid: "#CDD3D9", front: "#FBFCFC", side: "#C6CDD4", roof: "#FFFFFF", dark: "#DDE2E6", lit: "#F0C36B", shadow: "rgba(42,58,76,.17)", hot: ["#C8321F", "#8E1E10", "#E5604C"] },
  },
  {
    id: "dark", name: "Dark", lead: true, about: "The same page after hours", mode: "dark", corner: 10, picture: "city",
    colors: { bg: "#121716", panel: "#1A201E", line: "#2D3633", fg: "#EDF2F0", muted: "#9CA8A3", accent: "#FF6154", onAccent: "#1B0705", spot: "#FF6154", onSpot: "#1B0705", rest: "#6C7974", good: "#46C98F", warn: "#F0B03F", bad: "#FF9A90" },
    head: { face: "Onest", size: 1, track: -0.04 },
    material: { grid: "#252D2B", front: "#3A4441", side: "#252D2A", roof: "#6C7974", dark: "#4B5652", lit: "#FFD98A", hot: ["#FF6154", "#A5332A", "#FF9A90"] },
  },
  {
    id: "city", name: "City", lead: true, about: "Marigold sky, teal towers, one monster", mode: "light", corner: 4, picture: "city",
    colors: { bg: "#F6B026", panel: "#FAC55E", line: "#CB8A14", fg: "#082B2C", muted: "#253D37", accent: "#8E130E", onAccent: "#FFF8E6", spot: "#BF231D", onSpot: "#FFF8E6", rest: "#19706A", good: "#0A4D33", warn: "#5A2E00", bad: "#8C100C" },
    head: { face: "Dela Gothic One", size: 0.86, track: -0.02 },
    material: { grid: "#D48810", front: "#11605B", side: "#0A4444", roof: "#E6F1DA", dark: "#2E8077", lit: "#FFE58A", hot: ["#11605B", "#0A4444", "#FFFFFF"], ground: "#E3920F", monster: ["#E0322A", "#9F1B1B"] },
  },
  {
    id: "plain", name: "Plain", about: "White, graphite and one red", mode: "light", corner: 10, picture: "city",
    colors: { bg: "#FAFBFA", panel: "#F0F3F1", line: "#DBE1DE", fg: "#101614", muted: "#56615D", accent: "#C92A21", onAccent: "#FFF8F4", spot: "#D92F26", onSpot: "#FFF8F4", rest: "#7F8A86", good: "#0C6540", warn: "#7A4700", bad: "#A8211A" },
    head: { face: "Onest", size: 1, track: -0.04 },
    material: { grid: "#DDE3E0", front: "#3C4542", side: "#1E2523", roof: "#AEB8B4", dark: "#5B6662", lit: "#FFD98A", hot: ["#D92F26", "#96180F", "#FF7C6D"] },
  },
  {
    id: "blueprint", name: "Blueprint", about: "White line on blue", mode: "dark", corner: 0, picture: "city",
    colors: { bg: "#1B45C4", panel: "#1739A6", line: "#5C7EE8", fg: "#F3F7FF", muted: "#D0DCFF", accent: "#F3F7FF", onAccent: "#1739A6", spot: "#F3F7FF", onSpot: "#1739A6", rest: "#8DA8F5", good: "#9BF0C4", warn: "#FFD98A", bad: "#FFC4BD" },
    head: { face: "Geologica", size: 0.96, track: -0.045 },
    material: { grid: "#4166DB", front: "#1B45C4", side: "#1739A6", roof: "#2A55D6", dark: null, lit: "#F3F7FF", stroke: "#DCE6FF", hot: ["#F3F7FF", "#BFD0FF", "#FFFFFF"] },
  },
  {
    id: "night", name: "Night", about: "Deep blue with amber windows", mode: "dark", corner: 14, picture: "city",
    colors: { bg: "#0D2633", panel: "#133342", line: "#27505F", fg: "#F4EFDF", muted: "#A9BDC2", accent: "#FFC553", onAccent: "#1D1606", spot: "#FFC553", onSpot: "#1D1606", rest: "#55808F", good: "#5CD3A0", warn: "#FFB27A", bad: "#FF9A90" },
    head: { face: "Instrument Sans", size: 1, track: -0.03 },
    material: { grid: "#16394A", front: "#1A4050", side: "#112F3D", roof: "#2A5868", dark: "#245061", lit: "#FFC553", hot: ["#FFC553", "#B97D18", "#FFE3A3"] },
  },
  {
    id: "print", name: "Print", about: "Two inks, slightly out of register", mode: "light", corner: 0, picture: "city",
    colors: { bg: "#F1F3EA", panel: "#E4EADB", line: "#A9C4B5", fg: "#00534C", muted: "#2D655D", accent: "#AE2D22", onAccent: "#FFF8F4", spot: "#F05540", onSpot: "#1F0905", rest: "#3A8C83", good: "#0C6540", warn: "#7A4700", bad: "#9C1D16" },
    head: { face: "Big Shoulders", size: 1.04, track: -0.01 },
    material: { grid: "#D5DFCD", front: "#007A70", side: "#00534C", roof: "#FF8474", dark: "#4BA097", lit: "#F1F3EA", over: ["#0A3A33", "#F2442F"], hot: ["#FF6250", "#C63B2C", "#FF9C8E"] },
  },
  {
    id: "hatch", name: "Hatch", about: "The year as one creature, grown from habits", mode: "light", corner: 24, picture: "creature",
    colors: { bg: "#FF9FC6", panel: "#FFF1F6", line: "#E4709E", fg: "#33091D", muted: "#5A2340", accent: "#18379F", onAccent: "#FFFFFF", spot: "#2455E6", onSpot: "#FFFFFF", rest: "#A13A68", good: "#064A2D", warn: "#5A3000", bad: "#860D1C" },
    head: { face: "Bagel Fat One", size: 1, track: -0.015 },
    material: { grid: "#F58AB5", front: "#FFF1F6", side: "#E4709E", roof: "#FFFFFF", dark: "#FFC4DC", lit: "#2455E6", hot: ["#2455E6", "#173A9F", "#6FB7FF"] },
  },
  {
    id: "tune", name: "Tune", about: "The year as a punched paper roll that plays", mode: "light", corner: 0, picture: "roll",
    colors: { bg: "#FF4F2E", panel: "#F1F5F2", line: "#CF3A1B", fg: "#1C0A06", muted: "#3A1009", accent: "#1C0A06", onAccent: "#F1F5F2", spot: "#1C0A06", onSpot: "#F1F5F2", rest: "#7A1B0A", good: "#04281A", warn: "#331500", bad: "#4F0007" },
    head: { face: "Anybody", size: 0.74, track: -0.02 },
    material: { grid: "#EE4425", front: "#F1F5F2", side: "#A9BBB3", roof: "#FFFFFF", dark: "#E4EBE7", lit: "#FF4F2E", hot: ["#1C0A06", "#000000", "#4A2018"] },
  },
] as const satisfies readonly Look[];

export type LookId = (typeof LOOKS)[number]["id"];
export const isLook = (id: unknown): id is LookId => LOOKS.some((l) => l.id === id);
export const lookOf = (id: LookId): Look => LOOKS.find((l) => l.id === id)!;

export const THEME_KEY = "ca-theme";
/** For this tab only: a look that an address asked for. Not the visitor's own choice. */
export const VISIT_KEY = "ca-look";
/** Follow the computer: Model by day and Dark by night. */
export const AUTO = "system";
export const AUTO_LOOKS = { light: "model", dark: "dark" } as const;
/** Where the looks from before these went. Someone who chose one keeps the nearest. */
export const MOVED_LOOKS: Record<string, LookId> = { midnight: "dark", nord: "dark", mono: "dark", paper: "model", solar: "model", rose: "model" };

const FALLBACK = "system-ui, sans-serif";
const family = (face: keyof typeof FACES) => `"${face}", "${face} fallback", ${FALLBACK}`;
/** The typeface of the pages, and for each look's headlines. Only what a page uses is loaded. */
export const FACE_CSS = Object.entries(FACES)
  .map(
    ([name, f]) =>
      `@font-face{font-family:"${name}";font-weight:${f.weight};font-display:swap;src:url(/fonts/${f.file}.woff2) format("woff2")}` +
      // The same room, line for line, until it is here.
      `@font-face{font-family:"${name} fallback";src:local("Arial"),local("ArialMT"),local("Roboto"),local("Liberation Sans");size-adjust:${f.fit};ascent-override:${f.ascent};descent-override:${f.descent};line-gap-override:${f.gap}}`,
  )
  .join("");

const vars = (c: object) => Object.entries(c).map(([k, v]) => `--${k.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)}:${v}`).join(";");
const headVars = ({ head, corner }: Look) => `--head:${family(head.face)};--head-weight:${headWeight(head.face)};--head-size:${head.size};--head-track:${head.track}em;--corner:${corner}px`;
/** What a picture stands on, for whatever comes under it on the page. */
const landOf = ({ picture, material: m, colors: c }: Look) => m.ground ?? (picture === "creature" ? m.grid : picture === "roll" ? c.panel : c.bg);
/** Onest is also the text, so its headlines say how heavy they are. */
const headWeight = (face: keyof typeof FACES) => (face === "Onest" ? 640 : FACES[face].weight);
const block = (selector: string, l: Look) => `${selector}{color-scheme:${l.mode};${vars(l.colors)};--land:${landOf(l)};${headVars(l)}}`;

/**
 * One look turning into another (src/web/looks.ts). The new page is clipped to an edge that
 * moves and nothing fades, and what has a name of its own, the switcher, stays still above
 * it. Who asks for less motion gets a short fade.
 */
const CHANGE_CSS = `@media (prefers-reduced-motion:no-preference){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none;mix-blend-mode:normal}::view-transition-old(switcher),::view-transition-old(switcher-folded),::view-transition-old(more-looks){display:none}}@media (prefers-reduced-motion:reduce){::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation-duration:150ms}}`;

/** Every look as custom properties. With nothing chosen, the computer's setting decides. */
export const THEME_CSS = [
  FACE_CSS,
  `:root{--text:${family("Onest")};--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--out:cubic-bezier(.23,1,.32,1);--move:cubic-bezier(.77,0,.175,1)}`,
  block(":root", lookOf(AUTO_LOOKS.light)),
  `@media (prefers-color-scheme:dark){${block(":root", lookOf(AUTO_LOOKS.dark))}}`,
  ...LOOKS.map((l) => block(`:root[data-theme="${l.id}"]`, l)),
  // A button for a look shows that look's own colors, whatever the page wears.
  ...LOOKS.map((l) => `[data-look="${l.id}"]{--look-bg:${l.colors.bg};--look-spot:${l.colors.spot};--look-line:${l.colors.rest};--look-fg:${l.colors.fg};--look-land:${landOf(l)}}`),
  CHANGE_CSS,
].join("");

/**
 * Runs before anything is drawn, so the right look is there from the first frame. In
 * order: the look an address asks for, which lasts for this tab; the visitor's own
 * choice; the computer's setting.
 */
export const THEME_SCRIPT = `(function(){var d=document.documentElement,t,ids=${JSON.stringify(LOOKS.map((l) => l.id))},old=${JSON.stringify(MOVED_LOOKS)},ok=function(x){return ids.indexOf(x)>=0&&x};d.classList.add("js");t=ok(new URLSearchParams(location.search).get("look"));try{if(t)sessionStorage.setItem("${VISIT_KEY}",t);else t=ok(sessionStorage.getItem("${VISIT_KEY}"));if(!t){t=localStorage.getItem("${THEME_KEY}");if(old[t])localStorage.setItem("${THEME_KEY}",t=old[t]);t=ok(t)}}catch(e){}if(t)d.dataset.theme=t})();`;

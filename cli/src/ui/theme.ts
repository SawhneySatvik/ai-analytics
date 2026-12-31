// Three looks: for a dark terminal, for a light one, and with no color at all.
// Ordinary text always keeps the terminal's own color, so it can be read whatever
// the background turns out to be. Color only marks what is chosen, what is wrong,
// and how much of something there is.

import type { Style } from "./line.js";

export const THEMES = ["dark", "light", "none"] as const;
export type Mode = (typeof THEMES)[number];

export interface Theme {
  mode: Mode;
  strong: Style;
  muted: Style;
  /** Lines and empty tracks: never text anyone has to read. */
  faint: Style;
  accent: Style;
  warn: Style;
  bad: Style;
  good: Style;
  /** The chosen row, tab or button. */
  chosen: Style;
  /** A keyboard key in a hint. */
  key: Style;
  /** Bars: the chosen part, and the rest. */
  pick: Style;
  rest: Style;
  /** Bars of what was reported and not counted. */
  gone: Style;
  /** From a day with nothing to the fullest one. */
  heat: { style: Style; glyph: string }[];
}

const colored = (mode: Mode, c: { muted: string; faint: string; accent: string; warn: string; bad: string; good: string; chosen: [string, string]; rest: string; gone: string; heat: string[] }): Theme => ({
  mode,
  strong: { bold: true },
  muted: { color: c.muted },
  faint: { color: c.faint },
  accent: { color: c.accent },
  warn: { color: c.warn },
  bad: { color: c.bad },
  good: { color: c.good },
  chosen: { backgroundColor: c.chosen[0], color: c.chosen[1] },
  key: { color: c.accent },
  pick: { color: c.accent },
  rest: { color: c.rest },
  gone: { color: c.gone },
  heat: c.heat.map((color) => ({ style: { color }, glyph: "■" })),
});

const dark = colored("dark", {
  muted: "#9aa1ae", faint: "#4a5160", accent: "#7fb0ff", warn: "#f0b03f", bad: "#ff7b72", good: "#46c98f",
  chosen: ["#26406b", "#ffffff"], rest: "#59657a", gone: "#b48cd6", heat: ["#2f3541", "#2f4f85", "#4272bd", "#619bf0", "#b3d0ff"],
});
const light = colored("light", {
  muted: "#5b6270", faint: "#c2c8d2", accent: "#1a56c4", warn: "#8a5200", bad: "#b3261e", good: "#0f7048",
  chosen: ["#d3e2ff", "#0d1f3f"], rest: "#a6b1c4", gone: "#8a4fb3", heat: ["#dde1e8", "#a9c6f7", "#6f9fee", "#2f6bd8", "#0f3a8c"],
});
const none: Theme = {
  mode: "none",
  strong: { bold: true },
  muted: {},
  faint: { dimColor: true },
  accent: { bold: true },
  warn: { bold: true },
  bad: { bold: true },
  good: {},
  chosen: { inverse: true },
  key: { bold: true },
  pick: {},
  rest: {},
  gone: {},
  heat: ["·", "░", "▒", "▓", "█"].map((glyph) => ({ style: {}, glyph })),
};
const ALL: Record<Mode, Theme> = { dark, light, none };
export const themeOf = (mode: Mode): Theme => ALL[mode];

/** Light when the background is nearer white than black, going by how bright it looks. */
export function modeFor(rgb: [number, number, number]): Mode {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = rgb.map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "light" : "dark";
}

/** Some terminals say their colors in the environment, as "text;background". */
export function modeFromEnv(env: NodeJS.ProcessEnv): Mode | null {
  const bg = env.COLORFGBG?.split(";").at(-1);
  if (!bg || !/^\d+$/.test(bg)) return null;
  return Number(bg) === 7 || Number(bg) === 15 ? "light" : "dark";
}

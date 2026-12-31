// The dashboard's six looks. The colors live here and nowhere else: the page's
// style is written from them, and test/themes.test.ts holds every pair that has to
// be read to its contrast.

export interface Colors {
  bg: string;
  /** Fields, menus and what is chosen in a table. */
  panel: string;
  /** Hairlines. */
  line: string;
  fg: string;
  muted: string;
  /** What is chosen, and links. Never decoration. */
  accent: string;
  onAccent: string;
  /** Bars that are not the chosen one. */
  rest: string;
  good: string;
  warn: string;
  bad: string;
}
export interface Look {
  id: string;
  name: string;
  mode: "dark" | "light";
  colors: Colors;
}

const dark = { good: "#46c98f", warn: "#f0b03f", bad: "#ff8078" };
const light = { good: "#0c6540", warn: "#7a4700", bad: "#a8211a" };

export const LOOKS: Look[] = [
  { id: "midnight", name: "Midnight", mode: "dark", colors: { bg: "#0d0f13", panel: "#181c23", line: "#2a2f39", fg: "#eff1f5", muted: "#9ba3b2", accent: "#6aa6ff", onAccent: "#0a1424", rest: "#5d6880", ...dark } },
  { id: "nord", name: "Nord", mode: "dark", colors: { bg: "#171b21", panel: "#222830", line: "#363d48", fg: "#e6ebf3", muted: "#a3adbd", accent: "#83c8d8", onAccent: "#0f1d22", rest: "#667387", ...dark } },
  { id: "mono", name: "Mono", mode: "dark", colors: { bg: "#121212", panel: "#1e1e1e", line: "#333333", fg: "#f5f5f5", muted: "#a3a3a3", accent: "#e6e9ed", onAccent: "#121212", rest: "#6a6a6a", ...dark } },
  { id: "paper", name: "Paper", mode: "light", colors: { bg: "#f1eee8", panel: "#e5e1d9", line: "#cdc8be", fg: "#181d26", muted: "#4d5667", accent: "#0f43cc", onAccent: "#ffffff", rest: "#7f8694", ...light } },
  { id: "rose", name: "Rosé", mode: "light", colors: { bg: "#f7f2ef", panel: "#ece4e0", line: "#d8ccc6", fg: "#34212a", muted: "#6a555d", accent: "#b01c44", onAccent: "#ffffff", rest: "#978790", ...light } },
  { id: "solar", name: "Solar", mode: "light", colors: { bg: "#f4efe3", panel: "#e9e2cf", line: "#d1c8b0", fg: "#362819", muted: "#625342", accent: "#9c4404", onAccent: "#ffffff", rest: "#8f846e", ...light } },
];

export const THEME_KEY = "ca-theme";
/** Follow the computer: Paper by day and Midnight by night, as it were. */
export const AUTO = "system";
const AUTO_LOOKS = { dark: "midnight", light: "paper" } as const;

const vars = (c: Colors) => Object.entries(c).map(([k, v]) => `--${k.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)}:${v}`).join(";");
const block = (selector: string, l: Look) => `${selector}{color-scheme:${l.mode};${vars(l.colors)}}`;
const lookOf = (id: string) => LOOKS.find((l) => l.id === id)!;

/** Every look as custom properties. With nothing chosen, the computer's setting decides. */
export const THEME_CSS = [
  block(":root", lookOf(AUTO_LOOKS.dark)),
  `@media (prefers-color-scheme:light){${block(":root", lookOf(AUTO_LOOKS.light))}}`,
  ...LOOKS.map((l) => block(`:root[data-theme="${l.id}"]`, l)),
].join("");

/** Runs before anything is drawn, so a chosen look never flashes another one first. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t&&t!=="${AUTO}")document.documentElement.dataset.theme=t}catch(e){}`;

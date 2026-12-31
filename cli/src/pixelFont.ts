// Letters for a terminal, five pixels by seven. The cards' own lettering is smooth, and
// scaled down to ten pixels its B is an 8. These are drawn for that size: they only ever
// grow by whole pixels, the strokes first.

const GLYPHS: Record<string, string> = {
  "0": ".###. #...# #...# #...# #...# #...# .###.",
  "1": ".#. ##. .#. .#. .#. .#. ###",
  "2": "####. ....# ....# .###. #.... #.... #####",
  "3": "####. ....# ....# .###. ....# ....# ####.",
  "4": "#..#. #..#. #..#. ##### ...#. ...#. ...#.",
  "5": "##### #.... #.... ####. ....# ....# ####.",
  "6": ".###. #.... #.... ####. #...# #...# .###.",
  "7": "##### ....# ....# ...#. ..#.. ..#.. ..#..",
  "8": ".###. #...# #...# .###. #...# #...# .###.",
  "9": ".###. #...# #...# .#### ....# ....# .###.",
  ".": ". . . . . . #",
  A: ".###. #...# #...# ##### #...# #...# #...#",
  B: "####. #...# #...# ####. #...# #...# ####.",
  C: ".#### #.... #.... #.... #.... #.... .####",
  D: "####. #...# #...# #...# #...# #...# ####.",
  E: "##### #.... #.... ####. #.... #.... #####",
  F: "##### #.... #.... ####. #.... #.... #....",
  G: ".#### #.... #.... #.### #...# #...# .####",
  H: "#...# #...# #...# ##### #...# #...# #...#",
  I: "### .#. .#. .#. .#. .#. ###",
  K: "#...# #..#. #.#.. ##... #.#.. #..#. #...#",
  L: "#... #... #... #... #... #... ####",
  M: "#...# ##.## #.#.# #.#.# #...# #...# #...#",
  N: "#...# ##..# #.#.# #..## #...# #...# #...#",
  O: ".###. #...# #...# #...# #...# #...# .###.",
  P: "####. #...# #...# ####. #.... #.... #....",
  R: "####. #...# #...# ####. #.#.. #..#. #...#",
  S: ".#### #.... #.... .###. ....# ....# ####.",
  T: "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
  U: "#...# #...# #...# #...# #...# #...# .###.",
};
const ROWS = 7;
/** Which rows and columns thicken first: the ones that hold strokes. */
const TALLER = [0, 6, 3, 1, 5, 2, 4];

/** Rows of pixels, no wider than `width` and at most `height` high. Null for a sign it does not have, or when even the smallest letters do not fit. */
export function letters(text: string, width: number, height: number): boolean[][] | null {
  if (![...text].every((c) => c in GLYPHS)) return null;
  const glyphs = [...text].map((c) => GLYPHS[c].split(" "));
  const units = glyphs.reduce((n, g) => n + g[0].length, 0) + glyphs.length - 1;
  // Never much wider than high, or a word turns into stripes.
  const scale = Math.min(Math.floor(width / units), Math.max(1, Math.round(height / 4)));
  if (!scale || height < ROWS) return null;
  // What is left over thickens the outer strokes of every letter alike, or of none. The
  // smallest letters may lean on their left stroke, as a bold pixel font does.
  const spare = width - units * scale;
  const wide = glyphs.filter((g) => g[0].length > 1).length;
  const right = Math.min(Math.floor(scale / 2), Math.floor(spare / wide / 2));
  const left = scale === 1 ? Math.min(1, Math.floor(spare / wide)) : right;
  // Letters much taller than they are wide are hard to read.
  const tall = Math.min(height, Math.round(ROWS * scale * 1.7));
  const times = Array.from({ length: ROWS }, (_, r) => Math.floor(tall / ROWS) + (TALLER.indexOf(r) < tall % ROWS ? 1 : 0));
  return times.flatMap((n, r) => {
    const row = glyphs.flatMap((g, i) => [
      ...(i ? Array<boolean>(scale).fill(false) : []),
      ...[...g[r]].flatMap((ch, c) => Array<boolean>(scale + (g[r].length === 1 ? 0 : c === 0 ? left : c === g[r].length - 1 ? right : 0)).fill(ch === "#")),
    ]);
    return Array.from({ length: n }, () => row);
  });
}

// The pictures the front page asks the server for, all drawn when the site is built: three
// posters of Ana's year, and the city for whoever has no script to draw it.

import { SIZES, TEMPLATES, type Size, type TemplateId } from "../cards";
import { drawPicture } from "../picture";
import { SvgPen } from "../picture/pen";
import { unpack, type PackedYear } from "../picture/year";
import { lookOf, type LookId } from "../themes";
import { exampleCard, PEOPLE } from "./people";
import pictures from "./pictures.json";

const [ana] = PEOPLE;
const SIZE: Size = "tall";
const poster = (id: TemplateId) => ({ ...TEMPLATES.find((t) => t.id === id)!,  file: `ana-${id}.svg`, ...SIZES[SIZE], alt: exampleCard(ana, id, SIZE).alt });
/** In the order they hang. */
export const POSTERS = [poster("city"), poster("creature"), poster("disc")];

const STILL = { w: 1440, h: 560 };
const still = (look: LookId) => {
  const pen = new SvgPen();
  const year = unpack((pictures as unknown as Record<string, PackedYear>).ana);
  drawPicture(pen, look, year, STILL.w, STILL.h, { stage: "hero" });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${STILL.w}" height="${STILL.h}" viewBox="0 0 ${STILL.w} ${STILL.h}"><rect width="${STILL.w}" height="${STILL.h}" fill="${lookOf(look).colors.bg}"/>${pen.done()}</svg>`;
};

/** Every picture under /example, by file name. */
export const PICTURES = new Map<string, () => string>([
  ...POSTERS.map((p) => [p.file, () => exampleCard(ana, p.id, SIZE).svg] as const),
  ["sky-model.svg", () => still("model")],
  ["sky-dark.svg", () => still("dark")],
]);

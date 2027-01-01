// A year on a plain page: a canvas for the script to draw in the look that is worn, its
// figures beside it, and a still picture for whoever has no script.

import { escapeXml as esc } from "../cards/frame";
import { pack, type PictureYear } from "../picture/year";

export const PICTURE_STYLE = `
.year-pic{position:relative}
.year-pic canvas{width:100%;height:100%}
.year-pic img{width:100%;height:auto}
html:not(.js) .year-pic canvas{display:none}
.reads{display:grid}
h2 .reads{display:inline-grid}
.reads>span{grid-area:1/1}
.reads>.creature,.reads>.roll,[data-theme=hatch] .reads>.city,[data-theme=tune] .reads>.city{visibility:hidden}
[data-theme=hatch] .reads>.creature,[data-theme=tune] .reads>.roll{visibility:visible}
`;

/** Nothing in it can end the script it is in: it is numbers and names of models. */
const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export interface Figure {
  /** hero stands on the lower edge of its box; fill has the box to itself. */
  stage: "hero" | "fill";
  /** Days that stand out. */
  glow?: readonly number[];
  /** What it shows, for who cannot see it. */
  label: string;
  /** The address of a still one. */
  still: { src: string; w: number; h: number };
}
export const yearFigure = (y: PictureYear, f: Figure) =>
  `<figure class="year-pic ${f.stage}"><canvas role="img" aria-label="${esc(f.label)}"></canvas><script type="application/json" data-year="${f.stage}"${f.glow ? ` data-glow="${f.glow.join(" ")}"` : ""}>${json(pack(y))}</script><noscript><img src="${esc(f.still.src)}" width="${f.still.w}" height="${f.still.h}" alt="${esc(f.label)}"></noscript></figure>`;

/**
 * How to read the picture. There are three kinds, and which one is there is up to the look,
 * so all three are on the page in one place: it takes the same room whichever is shown.
 */
export function howToRead(y: PictureYear): string {
  const hours = y.days.some((d) => d?.hours !== undefined);
  const unknown = y.reported ? " Nobody knows the hours of the days that only Claude Code reports, so those stay dark." : "";
  return `<span class="reads"><span class="city">Every building is a day, taller when busier. Lit windows are work after 8pm.${unknown}</span><span class="creature">Every bar is a day. More tokens make the creature larger, each model is a tooth, and work after 8pm opens its eyes.</span><span class="roll">Every column is a day, ${hours ? "with a hole for each hour of work, midnight at the bottom" : "with more holes the busier it was"}.</span></span>`;
}

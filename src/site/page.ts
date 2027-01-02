// What every plain page of the site does once its script is here: the switcher, commands
// that can be copied, and pictures of a year that came with the page.

import { unpack, type PackedYear } from "../lib/picture/year";
import { bindSwitchers, setEdge } from "../web/looks";
import { build, edgeOf, show } from "./picture";

/** The button next to a command. If the browser does not let it copy, the command is selected instead. */
function bindCopies(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    const code = b.parentElement!.querySelector("code")!;
    const word = b.textContent;
    let back = 0;
    b.addEventListener("click", async () => {
      const copied = await navigator.clipboard?.writeText(code.textContent).then(() => true, () => false);
      if (!copied) getSelection()?.selectAllChildren(code);
      b.dataset.state = copied ? "copied" : "selected";
      b.textContent = copied ? "Copied" : "Selected";
      clearTimeout(back);
      back = window.setTimeout(() => {
        b.textContent = word;
        delete b.dataset.state;
      }, 2400);
    });
  }
}

export function startPage(): void {
  bindSwitchers();
  bindCopies();
  for (const data of document.querySelectorAll<HTMLScriptElement>("script[data-year]")) {
    const canvas = data.parentElement!.querySelector("canvas")!;
    const stage = data.dataset.year === "fill" ? "fill" : "hero";
    const year = unpack(JSON.parse(data.textContent) as PackedYear);
    // A year from a link does not say at which hours, so that edge stays somebody else's.
    if (year.days.some((d) => d?.hours)) setEdge(edgeOf(year));
    const glow = data.dataset.glow?.split(" ").map(Number);
    build(show(canvas, year, { stage, days: true, grow: 0, ...(glow && { glow, dim: 0.7, walker: glow[0] }) }));
  }
}

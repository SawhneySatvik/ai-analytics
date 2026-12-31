// Cards as files. The picture is drawn here, on this machine, from outlines, so it
// needs no fonts and no network.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Card } from "@core/cards";

/** PNG bytes, or null where the optional image renderer has no build. */
export async function toPng(svg: string): Promise<Uint8Array | null> {
  try {
    const { Resvg } = await import("@resvg/resvg-js");
    return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
  } catch {
    return null;
  }
}

/** Write a card and return where it went. Without the renderer it is an SVG. */
export async function saveCard(card: Card, dir: string, name: string): Promise<string> {
  const png = await toPng(card.svg);
  const path = join(dir, `${name}.${png ? "png" : "svg"}`);
  await writeFile(path, png ?? card.svg);
  return path;
}

/** Open a file or page with whatever the system uses for it. */
export async function openPath(target: string): Promise<boolean> {
  const { spawn } = await import("node:child_process");
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [target]] : process.platform === "win32" ? ["explorer.exe", [target]] : ["xdg-open", [target]];
  return new Promise((done) => {
    const child = spawn(cmd as string, args as string[], { detached: true, stdio: "ignore" });
    child.once("error", () => done(false));
    child.once("spawn", () => {
      child.unref();
      done(true);
    });
  });
}

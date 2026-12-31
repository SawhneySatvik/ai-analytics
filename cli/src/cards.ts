// Cards as files. The picture is drawn here, on this machine, from outlines, so it
// needs no fonts and no network.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

import { renderCard, SIZE_IDS, TEMPLATES, type Card, type CardOptions, type Size, type TemplateId } from "@core/cards";
import type { TokenYear } from "@core/tokenYear/types";

/** WebAssembly, so one file serves every system and no part of the install can go missing quietly. */
const renderer = async () => {
  const { initWasm, Resvg } = await import("@resvg/resvg-wasm");
  await initWasm(await readFile(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")));
  return Resvg;
};
let started: ReturnType<typeof renderer> | undefined;
export const startRenderer = () => (started ??= renderer());

/** PNG bytes, or null where the image renderer cannot start. */
export async function toPng(svg: string): Promise<Uint8Array | null> {
  try {
    const Resvg = await startRenderer();
    const card = new Resvg(svg, { font: { loadSystemFonts: false } });
    const image = card.render();
    const png = image.asPng();
    // This memory is outside what JavaScript cleans up.
    image.free();
    card.free();
    return png;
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

/** The same place whichever folder the command runs in, so nothing lands in a repository. */
export const defaultFolder = (period: string) => join(homedir(), `token-year-${period}`);

export interface MadeCard {
  id: TemplateId;
  name: string;
  /** Path of each size. */
  files: Partial<Record<Size, string>>;
  alt: string;
  post: string;
}

export interface MakeOptions extends Omit<CardOptions, "size"> {
  templates?: readonly TemplateId[];
  sizes?: readonly Size[];
}

/** Draw cards into a folder. Cards with nothing to show are left out. */
export async function makeCards(year: TokenYear, dir: string, o: MakeOptions = {}): Promise<MadeCard[]> {
  const { templates = TEMPLATES.map((t) => t.id), sizes = SIZE_IDS, ...options } = o;
  await mkdir(dir, { recursive: true });
  const made: MadeCard[] = [];
  // With someone to face, the match is what they came for.
  const order = [...TEMPLATES].sort((a, b) => Number(b.id === "versus") - Number(a.id === "versus"));
  for (const { id, name } of order.filter((t) => templates.includes(t.id))) {
    const files: MadeCard["files"] = {};
    let card: Card | null = null;
    for (const size of sizes) {
      card = renderCard(id, year, { ...options, size });
      if (card) files[size] = await saveCard(card, dir, size === "wide" ? id : `${id}-${size}`);
    }
    if (card) made.push({ id, name, files, alt: card.alt, post: card.post });
  }
  return made;
}

/** False over SSH, in CI and where there is no screen, so nothing hangs or surprises. */
export function canOpen(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.CI || env.SSH_CONNECTION || env.SSH_TTY) return false;
  return process.platform === "darwin" || process.platform === "win32" || !!(env.DISPLAY || env.WAYLAND_DISPLAY);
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

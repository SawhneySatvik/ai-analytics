// What the front page does to the city when a scene is left. The page here is a stand-in,
// the time is GSAP's own.

import { afterEach, describe, expect, it, vi } from "vitest";

import type { Scene } from "../src/lib/picture";

vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: { addEventListener: () => {} } }));
vi.mock("../src/site/year", () => ({ example: { start: "2026-01-01", days: [] }, year: () => null }));
vi.mock("../src/site/picture", () => ({ calm: { matches: false }, show: () => null, under: () => 300 }));

const element = () => ({ classList: { add() {}, remove() {} }, style: { setProperty() {} }, parentElement: { style: { setProperty() {} } }, addEventListener() {}, setAttribute() {}, textContent: "", offsetTop: 0, offsetHeight: 100 });

describe("leaving the question", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("gives the city the room of where the page is by then, and not of the scene before", async () => {
    vi.stubGlobal("document", { querySelector: element, querySelectorAll: () => [element()] });
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 844);
    vi.stubGlobal("addEventListener", () => {});
    const { asking } = await import("../src/site/asking");
    let scene: Scene = { top: 445 };
    const sky = { canvas: element() as unknown as HTMLCanvasElement, set: (s: Partial<Scene>) => void (scene = { ...scene, ...s }), year() {}, scene: () => scene, at: () => ({ x: 0, y: 0 }), after() {} };
    // The page went straight to the top, where the first words take 445.
    const ask = asking(sky, () => sky.set({ top: 445 }));
    ask.enter();
    sky.set({ zoom: 1, dim: 1, top: 445 });
    ask.leave();
    await vi.waitFor(() => expect(scene.zoom).toBe(0), 3000);
    expect(scene.top).toBe(445);
  });
});

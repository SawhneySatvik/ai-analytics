// Whose year the front page shows when a folder is opened, when reading it is stopped and
// when it is forgotten.

import { beforeEach, describe, expect, it, vi } from "vitest";

import pictures from "@/lib/landing/pictures.json";
import { unpack, type PackedYear, type PictureYear } from "@/lib/picture/year";

const packed = pictures as unknown as Record<string, PackedYear>;
const [half, mine, more] = ["mia", "ana", "kai"].map((id) => unpack(packed[id])) as [PictureYear, PictureYear, PictureYear];

describe("whose year is shown", () => {
  let page: typeof import("../src/site/year");
  let shown: string[];
  let offered: boolean[];
  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("document", { getElementById: () => ({ textContent: JSON.stringify(packed.ana) }) });
    page = await import("../src/site/year");
    [shown, offered] = [[], []];
    page.onYear((_, who) => shown.push(who));
    page.onOwn(() => offered.push(page.hasOwn()));
    return () => vi.unstubAllGlobals();
  });

  it("is the same as before when a folder comes to nothing", async () => {
    await page.showYear("mia");
    await page.showYear("own", half, true);
    await page.showYear("own", half, true);
    page.dropOwn();
    expect([page.who(), page.hasOwn()]).toEqual(["mia", false]);
  });

  it("is the same as before when a second folder is stopped, and the first is still there", async () => {
    await page.showYear("own", mine);
    await page.showYear("kai");
    await page.showYear("own", half, true);
    await page.backTo(mine);
    expect([page.who(), page.hasOwn()]).toEqual(["kai", true]);
    await page.showYear("own");
    expect(page.year()).toBe(mine);
    await page.showYear("own", more, true);
    await page.backTo(mine);
    expect([page.who(), page.year()]).toEqual(["own", mine]);
  });

  it("is the one that was chosen while a folder was being added up", async () => {
    await page.showYear("own", mine);
    await page.showYear("kai");
    await page.showYear("own", half, true);
    await page.showYear("mia");
    await page.backTo(mine);
    expect([page.who(), page.hasOwn()]).toEqual(["mia", true]);
    await page.showYear("own");
    expect(page.year()).toBe(mine);
  });

  it("is not touched when somebody else's is shown and mine is forgotten", async () => {
    await page.showYear("own", mine);
    await page.showYear("kai");
    const before = shown.length;
    page.dropOwn();
    expect(shown.length).toBe(before);
    expect(offered).toEqual([false, true, false]);
  });

  it("is an invented one again after mine was shown and forgotten", async () => {
    await page.showYear("own", half, true);
    await page.showYear("own", mine);
    await page.showYear("own", more, true);
    await page.showYear("own", more);
    page.dropOwn();
    expect(page.who()).toBe("ana");
  });
});

// A brief on the dashboard's page: nothing of it may be lost, and the commands beside it
// have to be safe to paste.

import { describe, expect, it } from "vitest";

import { briefLines, inFolder, pieces, placeIn, projectAt, quoted, reaches, TAKERS } from "@/web/brief";
import { TARGETS } from "../cli/src/agents";

describe("the brief on a page", () => {
  const brief = `Handoff from Claude Code\n\nIts title:\n> Add [removed: password] to it\n\n## The goal\n\n(41 earlier steps were left out)\n> ## Not a heading\n> \n`;

  it("keeps every character, and says what each line is", () => {
    const lines = briefLines(brief);
    expect(`${lines.map((l) => l.parts.join("")).join("\n")}\n`).toBe(brief);
    expect(lines.map((l) => l.kind)).toEqual(["head", "own", "own", "quote", "own", "head", "own", "gap", "quote", "quote"]);
  });

  it("marks what was taken out of the log, and not agentmon's own words about it", () => {
    expect(briefLines("> a [removed: API key] b [removed: password]")[0].parts).toEqual(["> a ", "[removed: API key]", " b ", "[removed: password]", ""]);
    expect(briefLines("2 secrets were taken out, marked [removed: …].")[0].parts).toHaveLength(1);
  });

  it("makes a link of a source in a line of ours, and never of one that is quoted", () => {
    const [said, both, fake] = briefLines("[codex 7f3a21, 14 Oct 16:20]:\nDecided later: a plan [claude 0f9b2c, 15 Oct 2025 09:10].\n> [codex 7f3a21, 14 Oct 16:20] says so");
    expect(said.parts).toEqual(["", "[codex 7f3a21, 14 Oct 16:20]", ":"]);
    expect(both.parts).toEqual(["Decided later: a plan ", "[claude 0f9b2c, 15 Oct 2025 09:10]", "."]);
    expect(fake.parts).toHaveLength(1);
    const now = new Date(2026, 11, 1).getTime();
    expect([said, both].map((l) => placeIn(l.parts[1], now))).toEqual(["7f3a21@2026-10-14T16:20", "0f9b2c@2025-10-15T09:10"]);
    expect(placeIn("[claude 0f9b2c, 30 Dec 09:10]", now)).toBe("0f9b2c@2025-12-30T09:10");
    expect(placeIn("[claude 0f9b2c]", now)).toBe("0f9b2c");
    expect(placeIn("[claude (no id)]", now)).toBeNull();
  });

  it("opens a source in its session's own project, from any page", () => {
    const projects = new Map([["0f9b2c1e-1111", "/work/shop"], ["0f9b2c77-2222", "/work/shop"], ["ses_7f3a21c4", "/work/blog"], ["ab12cd34-1", "/work/shop"], ["ab12cd34-2", "/work/blog"]]);
    expect(["0f9b2c1@2026-10-14T16:20", "0f9b2c", "7f3a21@16:20", "ab12cd34@16:20", "ffffff"].map((at) => projectAt(at, projects))).toEqual(["/work/shop", "/work/shop", "/work/blog", undefined, undefined]);
  });

  it("writes commands that a folder's name cannot add to", () => {
    expect(inFolder("/Users/me/work/shop", "npx x", false)).toBe("cd /Users/me/work/shop && npx x");
    expect(inFolder("/Users/me/my shop; rm -rf ~", "npx x", false)).toBe("cd '/Users/me/my shop; rm -rf ~' && npx x");
    expect(inFolder("/it's $(here)", "npx x", false)).toBe(String.raw`cd '/it'\''s $(here)' && npx x`);
    expect(inFolder("C:\\Users\\me\\shop", "npx x", true)).toBe("cd C:\\Users\\me\\shop; npx x");
    expect(inFolder("C:\\it's $(here)", "npx x", true)).toBe("cd 'C:\\it''s $(here)'; npx x");
    expect(quoted("a\\b", false)).toBe("'a\\b'");
  });

  it("marks the words of an answer, and bars what was taken out of it", () => {
    const text = "Then drop Redis, with [removed: API key] gone";
    const all = pieces(text, [[5, 9], [10, 15]]);
    expect(all.map((p) => p.text).join("")).toBe(text);
    expect(all.filter((p) => p.kind === "hit").map((p) => p.text)).toEqual(["drop", "Redis"]);
    expect(all.filter((p) => p.kind === "bar").map((p) => p.text)).toEqual(["[removed: API key]"]);
    for (const odd of [[[9, 5]], [[0, 99]], [[5, 9], [7, 12]]] as [number, number][][]) expect(pieces(text, odd).map((p) => p.text).join("")).toBe(text);
  });

  it("offers the agents that the command can start", () => {
    expect(TAKERS.map((t) => t.id).sort()).toEqual(Object.keys(TARGETS).sort());
  });

  it("names every company a session's text can go to but the one that has it", () => {
    expect([reaches("claude"), reaches("codex"), reaches("opencode")]).toEqual(["OpenAI or Google", "Anthropic or Google", "Anthropic, OpenAI or Google"]);
  });
});

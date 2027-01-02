// A brief on the dashboard's page: nothing of it may be lost, and the commands beside it
// have to be safe to paste.

import { describe, expect, it } from "vitest";

import { briefLines, inFolder, quoted, reaches, TAKERS } from "@/web/brief";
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

  it("writes commands that a folder's name cannot add to", () => {
    expect(inFolder("/Users/me/work/shop", "npx x", false)).toBe("cd /Users/me/work/shop && npx x");
    expect(inFolder("/Users/me/my shop; rm -rf ~", "npx x", false)).toBe("cd '/Users/me/my shop; rm -rf ~' && npx x");
    expect(inFolder("/it's $(here)", "npx x", false)).toBe(String.raw`cd '/it'\''s $(here)' && npx x`);
    expect(inFolder("C:\\Users\\me\\shop", "npx x", true)).toBe("cd C:\\Users\\me\\shop; npx x");
    expect(inFolder("C:\\it's $(here)", "npx x", true)).toBe("cd 'C:\\it''s $(here)'; npx x");
    expect(quoted("a\\b", false)).toBe("'a\\b'");
  });

  it("offers the agents that the command can start", () => {
    expect(TAKERS.map((t) => t.id).sort()).toEqual(Object.keys(TARGETS).sort());
  });

  it("names every company a session's text can go to but the one that has it", () => {
    expect([reaches("claude"), reaches("codex"), reaches("opencode")]).toEqual(["OpenAI or Google", "Anthropic or Google", "Anthropic, OpenAI or Google"]);
  });
});

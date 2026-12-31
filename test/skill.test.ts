// The skill, the plugin, the public instructions and the paste prompt say the same
// thing, and nothing in them that the command would refuse.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildTokenYear } from "@/lib/tokenYear/build";
import { parsePeriod } from "@/lib/tokenYear/period";
import { SITE_URL } from "@/lib/site";
import { PASTE_PROMPT } from "@/lib/tokenYear/prompt";
import { readStory } from "@/lib/tokenYear/story";
import { hostileSnapshot } from "./support/hostile";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const page = read("public/year.md");
const skill = read("plugins/token-year/skills/make-token-year/SKILL.md");
const [, head, body] = skill.match(/^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/)!;
const field = (name: string) => head.match(new RegExp(`^${name}: (.*)$`, "m"))?.[1] ?? "";

describe("the skill", () => {
  it("is the public page with a heading for agents", () => {
    expect(body).toBe(page);
  });

  it("keeps to what every agent accepts", () => {
    expect(field("name")).toBe("make-token-year");
    expect(field("description").length).toBeLessThanOrEqual(1024);
    expect(field("description")).not.toContain(": ");
    expect(head.split("\n").map((l) => l.split(":")[0])).toEqual(["name", "description", "license", "compatibility"]);
  });

  it("shows an example the command accepts once it is filled in, and refuses as it stands", () => {
    const year = buildTokenYear(hostileSnapshot(), parsePeriod("2026", Date.UTC(2026, 11, 31, 20))!);
    const example = page.match(/```json\n([\s\S]*?)```/)![1];
    expect(readStory(JSON.parse(example.replace(/"<|>"/g, '"')), year, []).problems).toBeNull();
    const pasted = readStory(JSON.parse(example), year, []).problems!;
    expect(pasted).toHaveLength(5);
    for (const p of pasted) expect(p).toContain("is still the example");
  });
});

describe("the plugin", () => {
  it("is listed where it is, under a name that is not another project's", () => {
    const market = JSON.parse(read(".claude-plugin/marketplace.json"));
    const plugin = JSON.parse(read("plugins/token-year/.claude-plugin/plugin.json"));
    expect(market.plugins).toEqual([{ name: plugin.name, source: `./plugins/${plugin.name}`, description: plugin.description }]);
    expect(plugin.name).toBe("token-year");
  });

  it("starts the server the package has", () => {
    expect(JSON.parse(read("plugins/token-year/.mcp.json")).mcpServers.agentmon).toEqual({ command: "npx", args: ["-y", "agentmon@latest", "mcp"] });
  });
});

describe("the paste prompt", () => {
  it("is one line that works without the page it links to", () => {
    expect(PASTE_PROMPT).not.toContain("\n");
    expect(PASTE_PROMPT).toContain("`npx -y agentmon@latest year`");
    expect(PASTE_PROMPT).toContain(`${SITE_URL}/year.md`);
  });

  it("is the same wherever it is printed", () => {
    for (const file of ["README.md", "cli/README.md"]) expect(read(file), file).toContain(PASTE_PROMPT);
  });
});

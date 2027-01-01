// What the front page quotes: answers, a brief and a repeated instruction, for Ana's
// invented project. They come out of the same code that reads real sessions, from logs
// written here in the format of each agent, so the page cannot promise a line that
// agentmon would not write.
//
//   npm run gen:said   ->  src/lib/landing/said.json

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Agent } from "../src/lib/handoff/session";
import type { Said, SaidBrief } from "../src/lib/landing/said";
import { writeClaude, writeCodex, writeOpenCode, type Talk } from "../test/support/sessions";
import { DECIDED, half, HALF_AT, id, on, talkOf } from "../test/support/shop";

const NOW = new Date(2026, 11, 31, 12).getTime();
export const QUESTIONS = ["Why did we drop Redis?", "Which time zone do we store orders in?", "Who may cancel a paid order?"];

type Write = (home: string, t: Talk) => string;
const WRITE = { claude: writeClaude, codex: writeCodex, opencode: writeOpenCode } satisfies Partial<Record<Agent, Write>>;
type Writable = keyof typeof WRITE;

/** The quoted lines under one heading of a brief. */
const under = (brief: string, heading: string) => (brief.split(`\n## ${heading}\n`)[1] ?? "").split("\n## ")[0].split("\n").filter((l) => l.startsWith("> ")).map((l) => l.slice(2));

function linesOf(text: string): SaidBrief {
  const [question, answer] = under(text, "What was decided");
  const [command, ...printed] = under(text, "Commands and tests");
  const from = /\[\w+ [0-9a-f]+, [^\]]+\]/.exec(text.split("## The goal")[1])![0];
  return { asked: under(text, "The goal, in their words")[0], from, then: under(text, "What they said after that")[0], decided: [question, answer], changed: under(text, "Files changed"), ran: [command, printed.at(-1)!], left: under(text, "What is unfinished").at(-1)! };
}

export async function askInvented(): Promise<Said> {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "agentmon-said-")));
  const before = { ...process.env };
  const clock = Date.now;
  // A date gets its year once it is long ago, and this page should read the same next year.
  Date.now = () => NOW;
  Object.assign(process.env, { HOME: home, USERPROFILE: home, CLAUDE_HOME: join(home, ".claude"), CODEX_HOME: join(home, ".codex"), OPENCODE_HOME: join(home, ".local/share/opencode"), AGENTMON_HOME: join(home, ".agentmon") });
  try {
    // Read only now: where an agent keeps its logs is settled when these are loaded.
    const { ask } = await import("../src/lib/ask");
    const { saidBy, searchedText } = await import("../src/lib/ask/text");
    const { allow } = await import("../src/lib/handoff/consent");
    const { dayOf } = await import("../src/lib/handoff/source");
    const { handoff } = await import("../src/lib/handoff");
    const { repeats } = await import("../src/lib/repeats");
    const project = (name: string) => {
      const dir = join(home, "work", name);
      mkdirSync(join(dir, ".git"), { recursive: true });
      allow(dir, "handoff");
      allow(dir, "ask");
      return dir;
    };

    const shop = project("lemonade-shop");
    for (const told of DECIDED) WRITE[told[0]](home, talkOf(shop, told));
    // The session that is handed over further down the page is one of this project too, as in the guides.
    writeClaude(home, { id: id("0f9b2c1e"), cwd: shop, at: HALF_AT, title: "Discount codes", steps: half(shop) });

    const asked = [];
    for (const question of QUESTIONS) {
      const r = await ask(shop, question);
      asked.push({
        question,
        answers: r.answers.slice(0, 2).map((a) => ({ agent: a.agent, source: a.source, date: dayOf(a.at), who: saidBy(a.who, a.agent, "person"), question: a.question, quote: a.quote })),
        searched: searchedText(r.searched, NOW).join(" "),
      });
    }

    const briefs = {} as Said["briefs"];
    for (const agent of Object.keys(WRITE) as Writable[]) {
      const dir = project(`checkout-${agent}`);
      WRITE[agent](home, { id: id("0f9b2c1e"), cwd: dir, at: HALF_AT, title: "Discount codes", steps: half(dir) });
      briefs[agent] = linesOf((await handoff(dir)).brief.text);
    }

    const typed = project("lemonade-site");
    for (const [agent, head, at, text] of [
      ["claude", "28fa0c11", on(10, 5, 9, 20), "Use pnpm here, not npm."],
      ["codex", "29fb1d22", on(10, 21, 13, 37), "use pnpm, not npm"],
      ["claude", "2afc2e33", on(11, 11, 10, 4), "Please use pnpm here, not npm!"],
    ] as const)
      WRITE[agent](home, { id: id(head), cwd: typed, at, title: "Site", steps: [{ ask: text }, { say: "Will do." }] });
    const [repeat] = (await repeats([typed])).repeats;
    // The page tells them in the order they were typed in.
    const told = [...repeat.wordings].sort((a, b) => a.last.at - b.last.at);
    return { asked, briefs, repeat: { typed: told.map((w) => ({ text: w.text, source: w.last.source })), line: repeat.line } };
  } finally {
    Date.now = clock;
    for (const k of Object.keys(process.env)) if (!(k in before)) delete process.env[k];
    Object.assign(process.env, before);
    rmSync(home, { recursive: true, force: true });
  }
}

if (process.argv[1]?.endsWith("gen-said.ts"))
  void askInvented().then((said) => {
    writeFileSync(join(__dirname, "..", "src", "lib", "landing", "said.json"), `${JSON.stringify(said, null, 1)}\n`);
  });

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
import { writeClaude, writeCodex, writeOpenCode, type Step, type Talk } from "../test/support/sessions";

const NOW = new Date(2026, 11, 31, 12).getTime();
const on = (month: number, day: number, hour: number, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime();
const id = (head: string) => `${head}-4f1e-4222-8333-44445555${head.slice(0, 4)}`;
/** Nobody's key. Put together here so that no tool takes this file for a leak. */
const KEY = ["sk", "ant", "api03", "q7Zk2XvT9mLp4RsWc8NyB3hJd6FgA5Ue1QxKoVtPiCzMrHwSbYnEaGlDuO0fjIq7Zk2XvT9mLp4Rs"].join("-");
export const QUESTIONS = ["Why did we drop Redis?", "Which time zone do we store orders in?", "Who may cancel a paid order?"];

type Write = (home: string, t: Talk) => string;
const WRITE = { claude: writeClaude, codex: writeCodex, opencode: writeOpenCode } satisfies Partial<Record<Agent, Write>>;
type Writable = keyof typeof WRITE;

/** The session that is handed over: one piece of work, half done. */
const half = (cwd: string): Step[] => [
  { ask: "Add a discount code field to the checkout. Codes come from the coupons table." },
  { question: "Should an expired code show an error, or be ignored?", answer: "Show an error" },
  { todos: [["Add the field", "completed"], ["Fix the rounding", "completed"], ["Show an error for an expired code", "pending"]] },
  { edit: join(cwd, "src/checkout.ts") },
  { edit: join(cwd, "src/discount.ts"), how: "added" },
  { ask: `Round half up, not half to even. The key for the test shop is ${KEY}` },
  { run: "npm test", exit: 1, out: "FAIL test/checkout.test.ts\nexpired code: expected an error\nTests  1 failed | 12 passed (13)" },
  { say: "Rounding is half up now. One test still fails: an expired code is accepted." },
];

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
    const { adviceOn } = await import("../src/lib/repeats/advice");
    const project = (name: string) => {
      const dir = join(home, "work", name);
      mkdirSync(join(dir, ".git"), { recursive: true });
      allow(dir, "handoff");
      allow(dir, "ask");
      return dir;
    };

    const shop = project("lemonade-shop");
    const talk = (agent: Writable, head: string, at: number, title: string, steps: Step[]) => WRITE[agent](home, { id: id(head), cwd: shop, at, title, steps });
    talk("codex", "7f3a21c4", on(10, 14, 16, 18), "Slow login after a deploy", [
      { ask: "The login page is slow right after we deploy. Find out why." },
      { say: "Every deploy empties Redis, so the first visitors wait while it fills again. Only logins are kept in it." },
      { ask: "Then let's drop Redis. It is cold after every deploy, and Postgres is fast enough for 300 logins a day." },
      { say: "Logins are in Postgres now. The page takes 90 ms after a deploy." },
    ]);
    talk("claude", "b21c9f0e", on(11, 20, 10, 2), "Limit guesses at coupon codes", [
      { ask: "People are guessing coupon codes. Add a limit." },
      { question: "Should the limit be kept in Redis or in Postgres?", answer: "Postgres. Redis has been gone since October, don't bring it back." },
      { say: "Ten tries an hour for each address." },
    ]);
    talk("claude", "3c5e08aa", on(5, 25, 11, 40), "Orders on the wrong day", [
      { ask: "Two orders show up on the wrong day. Store every order in UTC, and use the shop's time zone only to show it." },
      { say: "Both are fixed, and the old orders are converted." },
    ]);
    talk("opencode", "d90b17e2", on(7, 16, 9, 12), "Opening hours", [
      { ask: "Show the opening hours in the visitor's own time zone. Orders stay in UTC, as they are." },
      { say: "The hours follow the visitor now. Nothing about orders has changed." },
    ]);
    talk("claude", "51fe6c0d", on(9, 30, 14, 5), "Cancel an order", [
      { ask: "Add a button to cancel an order." },
      { question: "Who may cancel an order that is already paid?", answer: "Only the shop owner. A customer writes to us first, because of the refund." },
      { say: "The button is there for the owner." },
    ]);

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
      WRITE[agent](home, { id: id("0f9b2c1e"), cwd: dir, at: on(12, 17, 15, 30), title: "Discount codes", steps: half(dir) });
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
    return { asked, briefs, repeat: { typed: repeat.wordings.map((w) => ({ text: w.text, source: w.last.source })), line: repeat.line, says: adviceOn(repeat).then } };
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

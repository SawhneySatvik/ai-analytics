// The story of Ana's invented shop, as the front page and the guides tell it: what was
// decided in past sessions, and a piece of work that is handed over half done.

import { join } from "node:path";

import type { Step, Talk } from "./sessions";

/** In the computer's own time zone, as a person would say it. */
export const on = (month: number, day: number, hour: number, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime();
export const id = (head: string) => `${head}-4f1e-4222-8333-44445555${head.slice(0, 4)}`;
/** Nobody's key. Put together here so that no tool takes this file for a leak. */
const KEY = ["sk", "ant", "api03", "q7Zk2XvT9mLp4RsWc8NyB3hJd6FgA5Ue1QxKoVtPiCzMrHwSbYnEaGlDuO0fjIq7Zk2XvT9mLp4Rs"].join("-");
type Told = [agent: "claude" | "codex" | "opencode", head: string, at: number, title: string, steps: Step[]];

export const DECIDED: Told[] = [
  ["codex", "7f3a21c4", on(10, 14, 16, 18), "Slow login after a deploy", [
    { ask: "The login page is slow right after we deploy. Find out why." },
    { say: "Every deploy empties Redis, so the first visitors wait while it fills again. Only logins are kept in it." },
    { ask: "Then let's drop Redis. It is cold after every deploy, and Postgres is fast enough for 300 logins a day." },
    { say: "Logins are in Postgres now. The page takes 90 ms after a deploy." },
  ]],
  ["claude", "b21c9f0e", on(11, 20, 10, 2), "Limit guesses at coupon codes", [
    { ask: "People are guessing coupon codes. Add a limit." },
    { question: "Should the limit be kept in Redis or in Postgres?", answer: "Postgres. Redis has been gone since October, don't bring it back." },
    { say: "Ten tries an hour for each address." },
  ]],
  ["claude", "3c5e08aa", on(5, 25, 11, 40), "Orders on the wrong day", [
    { ask: "Two orders show up on the wrong day. Store every order in UTC, and use the shop's time zone only to show it." },
    { say: "Both are fixed, and the old orders are converted." },
  ]],
  ["opencode", "d90b17e2", on(7, 16, 9, 12), "Opening hours", [
    { ask: "Show the opening hours in the visitor's own time zone. Orders stay in UTC, as they are." },
    { say: "The hours follow the visitor now. Nothing about orders has changed." },
  ]],
  ["claude", "51fe6c0d", on(9, 30, 14, 5), "Cancel an order", [
    { ask: "Add a button to cancel an order." },
    { question: "Who may cancel an order that is already paid?", answer: "Only the shop owner. A customer writes to us first, because of the refund." },
    { say: "The button is there for the owner." },
  ]],
];
export const talkOf = (cwd: string, [, head, at, title, steps]: Told): Talk => ({ id: id(head), cwd, at, title, steps });

/** The session that is handed over: one piece of work, half done. */
export const half = (cwd: string): Step[] => [
  { ask: "Add a discount code field to the checkout. Codes come from the coupons table." },
  { question: "Should an expired code show an error, or be ignored?", answer: "Show an error" },
  { todos: [["Add the field", "completed"], ["Fix the rounding", "completed"], ["Show an error for an expired code", "pending"]] },
  { edit: join(cwd, "src/checkout.ts") },
  { edit: join(cwd, "src/discount.ts"), how: "added" },
  { ask: `Round half up, not half to even. The key for the test shop is ${KEY}` },
  { run: "npm test", exit: 1, out: "FAIL test/checkout.test.ts\nexpired code: expected an error\nTests  1 failed | 12 passed (13)" },
  { say: "Rounding is half up now. One test still fails: an expired code is accepted." },
];

export const HALF_AT = on(12, 17, 15, 30);

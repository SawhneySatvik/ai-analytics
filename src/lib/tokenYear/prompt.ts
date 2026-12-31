// The line people paste into their agent. It carries the command itself, so it works
// in an agent that cannot, or will not, open a web page.

export const SITE = "https://agentmon-ai-analytics.vercel.app";

export const PASTE_PROMPT =
  "Make my Token Year, a recap of my year with coding agents. Run `npx -y agentmon@latest year`: it counts my local agent logs, draws the cards on this machine and uploads nothing. " +
  `Then do what it prints to add a short roast in your own words, and show me the Poster. How it works: ${SITE}/year.md`;

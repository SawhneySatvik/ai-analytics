// The line people paste into their agent. It carries the command itself, so it works
// in an agent that cannot, or will not, open a web page.

import { SITE_URL } from "../site";
import { called } from "./period";

export const PASTE_PROMPT =
  "Make my Token Year, a recap of my year with coding agents. Run `npx -y agentmon@latest year`: it counts my local agent logs, draws the cards on this machine and uploads nothing. " +
  `It will ask you for a short roast: write it in your own words, then show me the Poster and the Roast. How it works: ${SITE_URL}/year.md`;

/** The same, for someone who was sent a link about `period`. `whose` is `@name's` or `this`. */
export const versusPrompt = (link: string, whose: string, period: string) =>
  `Put my ${called(period).span} with coding agents next to ${whose}. Run \`npx -y agentmon@latest year --vs '${link}'\`: it counts my local agent logs, draws our Versus card on this machine and uploads nothing. ` +
  `Then show me the card and the link to send back. How it works: ${SITE_URL}/year.md`;

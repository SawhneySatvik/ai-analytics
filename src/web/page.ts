// The one page the dashboard is drawn on, for `agentmon web` and for the hosted
// site. Everything on it is a file next to it: the policy lets nothing else run,
// and lets it talk to nobody but the server it came from.

import { createHash } from "node:crypto";

import { THEME_CSS, THEME_SCRIPT } from "../lib/themes";

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

const WAITING = "Reading your logs";
const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>agentmon</title>
<meta name="description" content="Tokens, models, projects, sessions and habits, counted from the logs your coding agents keep on your computer.">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>${THEME_CSS}</style>
<script>${THEME_SCRIPT}</script>
<link rel="stylesheet" href="/app/app.css">
<link rel="preload" href="/fonts/bricolage-700.woff2" as="font" type="font/woff2" crossorigin>
<script type="module" src="/app/app.js"></script>
</head>
<body>
<div id="root"><p class="first">${WAITING}</p></div>
<noscript><p class="first">This page counts your logs in the browser, so it needs JavaScript. In a terminal, npx agentmon@latest shows the same numbers.</p></noscript>
</body>
</html>
`;

export const SECURITY: Record<string, string> = {
  "content-security-policy": [
    "default-src 'none'",
    `script-src 'self' ${hash(THEME_SCRIPT)}`,
    `style-src 'self' ${hash(THEME_CSS)}`,
    // Cards are drawn in the page and shown from memory.
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    // On the site, logs are read by a worker.
    "worker-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
};

export const dashboardPage = (): { html: string; headers: Record<string, string> } => ({ html: HTML, headers: { "content-type": "text/html; charset=utf-8", ...SECURITY } });

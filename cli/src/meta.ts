import pkg from "../package.json";

// Author/links shown across the CLI (mirrors the web app's src/lib/links.ts).
export const VERSION = pkg.version;
export const AUTHOR = "Satvik Sawhney";
export const PORTFOLIO = "https://satviksawhney.vercel.app";
export const GITHUB_REPO = "https://github.com/SawhneySatvik/ai-analytics";

/** One-line author credit for --version / --help / non-TTY output. */
export const CREDIT_LINE = `by ${AUTHOR} · ${PORTFOLIO}`;
/** Star call-to-action with the full repo URL. */
export const STAR_LINE = `★ Star on GitHub: ${GITHUB_REPO}`;
/** Compact nudge for the live footer (URL lives in --help / the ? overlay). */
export const FOOTER_STAR = "★ star on GitHub";

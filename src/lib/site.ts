// Where the hosted site lives. One place, so social images, share links and the
// CLI cannot point at different hosts.

/** The production deployment. A preview or a custom domain overrides it by env. */
const DEFAULT_SITE = "https://agentmon-ai-analytics.vercel.app";

function configured(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL;
  if (url) return url;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL; // set on every Vercel build
  return vercel ? `https://${vercel}` : DEFAULT_SITE;
}

export const SITE_URL = configured().replace(/\/+$/, "");

/** Hosts whose links are ours. A link made before a change of domain still counts. */
export const SITE_HOSTS: readonly string[] = [SITE_URL, DEFAULT_SITE].map((u) => new URL(u).host);

// Where the hosted site lives. One place, so social images, share links and the
// CLI cannot point at different hosts.

/**
 * Every address the site has had, today's first. Links on all of them stay ours for good.
 *
 * To move the site, add the address here and publish the package before deploying. A package
 * that does not know an address refuses its links, so a domain connected in Vercel changes
 * nothing by itself.
 */
const SITES = ["https://agentmon.satviksawhney.in", "https://agentmon-ai-analytics.vercel.app"];

/** A copy hosted by someone else, or a test, says where it is. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || SITES[0]).replace(/\/+$/, "");

/** Hosts whose links are ours. */
export const SITE_HOSTS: readonly string[] = [SITE_URL, ...SITES].map((u) => new URL(u).host);

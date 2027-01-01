import type { NextConfig } from "next";

import { PREVIEWS } from "./src/lib/previews";
import { MOVED } from "./src/web/address";

// The hosted site: a front page, the dashboard for logs read in a browser, and the pages
// behind shared links. All of it is plain HTML from route handlers. The dashboard itself
// is bundled by scripts/build-web.mjs, once for here and once for `agentmon web`.
const config: NextConfig = {
  // A lockfile in a parent folder must not be mistaken for ours.
  outputFileTracingRoot: import.meta.dirname,
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  // `next dev` would write an AGENTS.md of its own into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // An address with a look in it unfurls in that look. The page itself reads the address too.
  rewrites: async () => ({
    beforeFiles: [
      ...PREVIEWS.map((look) => ({ source: "/", has: [{ type: "query" as const, key: "look", value: look }], destination: `/welcome/${look}` })),
      { source: "/", destination: `/welcome/${PREVIEWS[0]}` },
    ],
    afterFiles: [],
    fallback: [{ source: "/:path*", destination: "/lost" }],
  }),
  // Addresses from before there were five sections.
  redirects: async () => [...Object.entries(MOVED).map(([from, to]) => ({ source: `/${from}`, destination: `/${to}`, permanent: true })), { source: "/welcome", destination: "/", permanent: true }],
};

export default config;

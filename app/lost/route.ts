import { lostPage } from "@/lib/share/lost";

// What the site answers for an address it does not have (see next.config.ts).
export const dynamic = "force-dynamic";

export function GET(): Response {
  const { status, html, headers } = lostPage();
  return new Response(html, { status, headers: { ...headers, "cache-control": "public, max-age=60, s-maxage=3600" } });
}

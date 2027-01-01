import { guidePage } from "@/lib/guides/page";

// The list of guides, made once at build time.
export const dynamic = "force-static";

export function GET(): Response {
  const { status, html, headers } = guidePage(null);
  return new Response(html, { status, headers });
}

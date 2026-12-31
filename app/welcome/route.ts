import { landingPage } from "@/lib/landing/page";

// The hosted site serves this at / (see next.config.mjs). A plain page, made once at build time.
export const dynamic = "force-static";

export function GET(): Response {
  const { status, html, headers } = landingPage();
  return new Response(html, { status, headers });
}

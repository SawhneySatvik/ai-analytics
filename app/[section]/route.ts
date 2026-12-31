import { SECTIONS } from "@/lib/explore";
import { dashboardPage } from "@/web/page";

// The dashboard: one page at five addresses, the same as `agentmon web` serves. What it
// draws is in public/app (scripts/build-web.mjs), and the numbers come from the browser.
export const dynamic = "force-static";
export const dynamicParams = false;

export const generateStaticParams = () => SECTIONS.map((s) => ({ section: s.id }));

export function GET(): Response {
  const { html, headers } = dashboardPage();
  return new Response(html, { headers });
}

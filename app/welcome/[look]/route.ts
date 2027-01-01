import { landingPage } from "@/lib/landing/page";
import { PREVIEWS, type Preview } from "@/lib/previews";

// The hosted site serves this at / (see next.config.ts). Plain pages, made once at build
// time. They differ in the picture that a link to them unfurls with, and in nothing else.
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => PREVIEWS.map((look) => ({ look }));

export async function GET(_: Request, { params }: { params: Promise<{ look: string }> }): Promise<Response> {
  const { status, html, headers } = landingPage((await params).look as Preview);
  return new Response(html, { status, headers });
}

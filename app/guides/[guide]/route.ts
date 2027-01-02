import { guidePage, GUIDES, type GuideId } from "@/lib/guides/page";

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ guide: g.id }));

export async function GET(_: Request, { params }: { params: Promise<{ guide: string }> }): Promise<Response> {
  const { status, html, headers } = guidePage((await params).guide as GuideId);
  return new Response(html, { status, headers });
}

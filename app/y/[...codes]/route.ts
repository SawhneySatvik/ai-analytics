import { sharePage } from "@/lib/share/page";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ codes: string[] }> }): Promise<Response> {
  const { status, html, headers } = sharePage((await params).codes);
  return new Response(html, { status, headers });
}

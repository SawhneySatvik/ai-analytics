import { ImageResponse } from "next/og";

import { linkImage } from "@/lib/share/image";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ codes: string[] }> }): Promise<Response> {
  const svg = linkImage((await params).codes);
  if (!svg) return new Response("This link is not complete.", { status: 404, headers: { "cache-control": "no-store" } });
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- drawn on the server into a PNG
  return new ImageResponse(<img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} width={1200} height={630} />, {
    width: 1200,
    height: 630,
    // The address is the content, so the same address is always the same picture.
    headers: { "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable", "x-robots-tag": "noindex" },
  });
}

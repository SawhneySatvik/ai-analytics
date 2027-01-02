import { PICTURES } from "@/lib/landing/posters";

// The front page’s own pictures, all drawn at build time.
export const dynamic = "force-static";
export const dynamicParams = false;

export const generateStaticParams = () => [...PICTURES.keys()].map((file) => ({ file }));

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  const draw = PICTURES.get((await params).file);
  if (!draw) return new Response("No such picture.", { status: 404 });
  return new Response(draw(), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}

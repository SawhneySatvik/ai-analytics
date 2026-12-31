import { NextResponse } from "next/server";

import { getSnapshot } from "@/lib/cache";
import { localOnly } from "@/lib/localOnly";
import { memoizeQuery } from "@/lib/queryCache";
import { buildYearResponse } from "@/lib/responses";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = localOnly(async (req) => {
  const snap = await getSnapshot();
  const period = new URL(req.url).searchParams.get("period");
  const body = memoizeQuery(snap, `year:${period ?? ""}`, () => buildYearResponse(snap, period));
  return body ? NextResponse.json(body) : NextResponse.json({ error: "unknown period" }, { status: 400 });
});

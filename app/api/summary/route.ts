import { NextResponse } from "next/server";

import { getSnapshot } from "@/lib/cache";
import { localOnly } from "@/lib/localOnly";
import { filterKey, memoizeQuery } from "@/lib/queryCache";
import { parseFilters } from "@/lib/request";
import { buildSummaryResponse } from "@/lib/responses";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = localOnly(async (req) => {
  const snap = await getSnapshot();
  const params = new URL(req.url).searchParams;
  return NextResponse.json(
    memoizeQuery(snap, "summary:" + filterKey(params), () => buildSummaryResponse(snap, parseFilters(params))),
  );
});

import { NextResponse } from "next/server";

import { getSnapshot } from "@/lib/cache";
import { localOnly } from "@/lib/localOnly";
import { filterKey, memoizeQuery } from "@/lib/queryCache";
import { parseFilters } from "@/lib/request";
import { buildSessionDetailResponse, buildSessionsResponse } from "@/lib/responses";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = localOnly(async (req) => {
  const snap = await getSnapshot();
  const params = new URL(req.url).searchParams;
  const id = params.get("id");
  if (id) {
    const detail = memoizeQuery(snap, "session:" + id, () => buildSessionDetailResponse(snap, id));
    return detail
      ? NextResponse.json(detail)
      : NextResponse.json({ error: "session not found" }, { status: 404 });
  }
  return NextResponse.json(
    memoizeQuery(snap, "sessions:" + filterKey(params), () => buildSessionsResponse(snap, parseFilters(params))),
  );
});

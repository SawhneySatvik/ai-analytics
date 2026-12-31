import { NextResponse } from "next/server";

import { getSnapshot } from "@/lib/cache";
import { localOnly } from "@/lib/localOnly";
import { buildMetaResponse } from "@/lib/responses";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = localOnly(async () => NextResponse.json(buildMetaResponse(await getSnapshot())));

import { NextResponse } from "next/server";

import { getSnapshot } from "@/lib/cache";
import { localOnly } from "@/lib/localOnly";
import { buildMetaResponse } from "@/lib/responses";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Read every log again, even if no file looks changed. */
export const POST = localOnly(async () => NextResponse.json(buildMetaResponse(await getSnapshot(true))));

import { NextResponse } from "next/server";

import { refuseVisitor } from "@/lib/auth";
import { getBotStatus } from "@/lib/bots";
import { withSSHClient } from "@/lib/ssh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET() {
  const refusal = await refuseVisitor();
  if (refusal) return refusal;

  try {
    const bots = await withSSHClient(async (client) => getBotStatus(client));

    return NextResponse.json(bots, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch bot status.";

    return NextResponse.json(
      {
        error: "Unable to query remote process status.",
        details: message,
      },
      {
        status: 500,
        headers: NO_STORE_HEADERS,
      },
    );
  }
}

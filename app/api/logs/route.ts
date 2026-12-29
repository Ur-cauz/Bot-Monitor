import { NextResponse } from "next/server";

import { refuseVisitor } from "@/lib/auth";
import { getBotLogs, validateBotName } from "@/lib/bots";
import { withSSHClient } from "@/lib/ssh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const refusal = await refuseVisitor();
  if (refusal) return refusal;

  const { searchParams } = new URL(request.url);
  let name: string;

  try {
    name = validateBotName(searchParams.get("name"));
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Invalid bot name.",
      },
      {
        status: 400,
        headers: NO_STORE_HEADERS,
      },
    );
  }

  try {
    const linesParam = Number(searchParams.get("lines") ?? "80");
    const lines = Number.isFinite(linesParam) ? Math.min(Math.max(Math.floor(linesParam), 10), 300) : 80;

    const logs = await withSSHClient((client) => getBotLogs(client, name, lines));

    return NextResponse.json(
      {
        name,
        lines,
        logs,
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to fetch logs.";

    return NextResponse.json(
      {
        error: message,
      },
      {
        status: 500,
        headers: NO_STORE_HEADERS,
      },
    );
  }
}

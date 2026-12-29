import { NextResponse } from "next/server";

import { refuseVisitor } from "@/lib/auth";
import { runBotAction, validateBotName } from "@/lib/bots";
import { withSSHClient } from "@/lib/ssh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const ALLOWED_ACTIONS = new Set(["restart", "stop", "start"]);

interface RestartRequestBody {
  name?: unknown;
  action?: unknown;
}

export async function POST(request: Request) {
  const refusal = await refuseVisitor();
  if (refusal) return refusal;

  let body: RestartRequestBody;

  try {
    body = (await request.json()) as RestartRequestBody;
  } catch {
    return NextResponse.json(
      {
        error: "Invalid JSON body.",
      },
      {
        status: 400,
        headers: NO_STORE_HEADERS,
      },
    );
  }

  let name: string;

  try {
    name = validateBotName(body.name);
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

  const requestedAction = typeof body.action === "string" ? body.action.trim().toLowerCase() : "restart";

  if (!ALLOWED_ACTIONS.has(requestedAction)) {
    return NextResponse.json(
      {
        error: "Invalid action. Supported actions are restart, stop, and start.",
      },
      {
        status: 400,
        headers: NO_STORE_HEADERS,
      },
    );
  }

  try {
    const action = requestedAction as "restart" | "stop" | "start";
    const result = await withSSHClient((client) => runBotAction(client, name, action));

    return NextResponse.json(
      {
        success: result.success,
        name,
        action,
        message: result.message,
      },
      {
        status: result.success ? 200 : 502,
        headers: NO_STORE_HEADERS,
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to execute bot action.";

    return NextResponse.json(
      {
        success: false,
        error: message,
      },
      {
        status: 500,
        headers: NO_STORE_HEADERS,
      },
    );
  }
}

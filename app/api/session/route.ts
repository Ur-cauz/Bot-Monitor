import { NextResponse } from "next/server";

import { createSession, isConfigured, isPassword, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const WINDOW_MS = 10 * 60 * 1000;
const MAX_WRONG_TRIES = 8;

// Kept per server instance, so it slows guessing down but is not a hard limit. The long password is the real protection.
const wrongTries = new Map<string, { count: number; until: number }>();

function reply(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  if (!isConfigured()) return reply(503, "DASHBOARD_PASSWORD is not set on the server.");

  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  for (const [key, entry] of wrongTries) if (entry.until < now) wrongTries.delete(key);
  const tries = wrongTries.get(visitor);
  if (tries && tries.count >= MAX_WRONG_TRIES) return reply(429, "Too many wrong tries. Wait ten minutes.");

  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  if (!isPassword(body?.password)) {
    wrongTries.set(visitor, { count: (tries?.count ?? 0) + 1, until: now + WINDOW_MS });
    await new Promise((resolve) => setTimeout(resolve, 600));
    return reply(401, "That password is not right.");
  }

  wrongTries.delete(visitor);
  const response = NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  response.cookies.set(SESSION_COOKIE, createSession(), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}

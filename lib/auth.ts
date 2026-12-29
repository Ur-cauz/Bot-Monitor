import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const SESSION_COOKIE = "bot-monitor-session";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
const MIN_PASSWORD_LENGTH = 12;

/** The password from the environment, or null when it is missing or too short. Without one, nobody gets in. */
function configuredPassword(): string | null {
  const password = process.env.DASHBOARD_PASSWORD ?? "";
  return password.length >= MIN_PASSWORD_LENGTH ? password : null;
}

export function isConfigured(): boolean {
  return configuredPassword() !== null;
}

function sameText(a: string, b: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export function isPassword(input: unknown): boolean {
  const password = configuredPassword();
  return password !== null && typeof input === "string" && sameText(input, password);
}

// Signed with the password itself, so changing the password signs every device out.
function sign(expires: string, password: string): string {
  return createHmac("sha256", password).update(`bot-monitor:${expires}`).digest("hex");
}

export function createSession(now = Date.now()): string {
  const password = configuredPassword();
  if (!password) throw new Error("DASHBOARD_PASSWORD is not set.");
  const expires = String(now + SESSION_SECONDS * 1000);
  return `${expires}.${sign(expires, password)}`;
}

export function isSession(value: string | undefined, now = Date.now()): boolean {
  const password = configuredPassword();
  const match = /^(\d{13})\.([0-9a-f]{64})$/.exec(value ?? "");
  if (!password || !match) return false;
  return sameText(match[2], sign(match[1], password)) && Number(match[1]) > now;
}

export async function isSignedIn(): Promise<boolean> {
  return isSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Every API route calls this first. Returns the refusal to send, or null when the visitor is signed in. */
export async function refuseVisitor(): Promise<NextResponse | null> {
  if (await isSignedIn()) return null;
  return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

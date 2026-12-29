"use client";

import { type FormEvent, useState } from "react";

export default function SignIn({ ready }: { ready: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (response.ok) return window.location.reload();
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Could not sign in. Try again.");
    } catch {
      setError("No connection. Try again.");
    }
    setBusy(false);
  }

  return (
    <main className="sign-in">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/sticker.svg" width="116" height="116" alt="" />
      <h1>Bot Monitor</h1>
      {ready ? (
        <form onSubmit={(event) => void submit(event)}>
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required aria-describedby={error ? "problem" : undefined} />
          {error ? (
            <p id="problem" className="note bad" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="main" disabled={busy}>
            {busy ? "Signing in" : "Sign in"}
          </button>
        </form>
      ) : (
        <p>
          This dashboard is locked until it has a password. Set <code>DASHBOARD_PASSWORD</code> to at least 12 characters where the app is hosted, then deploy it again.
        </p>
      )}
    </main>
  );
}

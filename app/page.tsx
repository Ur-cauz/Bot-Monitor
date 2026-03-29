"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import BotCard from "@/components/BotCard";
import type { BotProcess } from "@/lib/types";

type BotAction = "restart" | "stop";

interface ActionResponse {
  success?: boolean;
  message?: string;
  error?: string;
}

const POLL_INTERVAL_MS = 7_000;
const REQUEST_TIMEOUT_MS = 6_500;

function formatLastUpdated(date: Date | null): string {
  if (!date) return "Waiting for first successful refresh";

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafely<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export default function Home() {
  const [bots, setBots] = useState<BotProcess[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [activeBotAction, setActiveBotAction] = useState<Record<string, boolean>>({});
  const [logsTarget, setLogsTarget] = useState<string | null>(null);
  const [logsContent, setLogsContent] = useState<string>("");
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);

  const loadStatus = useCallback(async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const response = await fetchWithTimeout(
        "/api/status",
        {
          method: "GET",
          cache: "no-store",
        },
        REQUEST_TIMEOUT_MS,
      );
      const payload = await parseJsonSafely<BotProcess[] | { error?: string; details?: string }>(response);

      if (!response.ok) {
        const message =
          payload && !Array.isArray(payload)
            ? payload.details || payload.error || "Status API request failed."
            : "Status API request failed.";
        throw new Error(message);
      }

      if (!Array.isArray(payload)) {
        throw new Error("Invalid status payload received from server.");
      }

      setBots(payload);
      setLastUpdated(new Date());
      setError(null);
    } catch (fetchError) {
      const message = fetchError instanceof Error ? fetchError.message : "Unable to refresh bot status.";
      setError(message);
    } finally {
      if (silent) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadStatus(false);

    const interval = setInterval(() => {
      void loadStatus(true);
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [loadStatus]);

  const handleAction = useCallback(
    async (botName: string, action: BotAction) => {
      setActiveBotAction((current) => ({ ...current, [botName]: true }));
      setNotice(null);

      try {
        const response = await fetchWithTimeout(
          "/api/restart",
          {
            method: "POST",
            cache: "no-store",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ name: botName, action }),
          },
          15_000,
        );
        const payload = await parseJsonSafely<ActionResponse>(response);

        if (!response.ok || !payload?.success) {
          throw new Error(payload?.error || payload?.message || `Failed to ${action} ${botName}.`);
        }

        setNotice(payload.message || `${botName} ${action} command sent.`);
        setError(null);
        await loadStatus(true);
      } catch (actionError) {
        const message = actionError instanceof Error ? actionError.message : `Failed to ${action} ${botName}.`;
        setError(message);
      } finally {
        setActiveBotAction((current) => ({ ...current, [botName]: false }));
      }
    },
    [loadStatus],
  );

  const handleViewLogs = useCallback(async (botName: string) => {
    setLogsTarget(botName);
    setLogsLoading(true);
    setLogsError(null);
    setLogsContent("");

    try {
      const response = await fetchWithTimeout(
        `/api/logs?name=${encodeURIComponent(botName)}&lines=120`,
        {
          method: "GET",
          cache: "no-store",
        },
        15_000,
      );
      const payload = await parseJsonSafely<{ logs?: string; error?: string }>(response);

      if (!response.ok) {
        throw new Error(payload?.error || "Unable to load bot logs.");
      }

      setLogsContent(payload?.logs || "");
    } catch (logError) {
      const message = logError instanceof Error ? logError.message : "Unable to load bot logs.";
      setLogsError(message);
    } finally {
      setLogsLoading(false);
    }
  }, []);

  const onlineCount = useMemo(() => bots.filter((bot) => bot.status === "online").length, [bots]);

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_#f1f5f9_0%,_#ffffff_45%,_#f8fafc_100%)] px-4 py-8 text-zinc-900 sm:px-8 dark:bg-[radial-gradient(circle_at_top_left,_#1a1f29_0%,_#09090b_55%,_#030712_100%)] dark:text-zinc-50">
      <div className="mx-auto w-full max-w-6xl">
        <header className="mb-8 rounded-3xl border border-zinc-200/70 bg-white/90 p-6 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/70">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Termux Bot Monitor</h1>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Live process health and controls for bots running on your Android device.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadStatus(true)}
              className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              disabled={refreshing}
            >
              {refreshing ? "Refreshing..." : "Refresh Now"}
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/80">
              <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Total Bots</p>
              <p className="mt-2 text-2xl font-semibold">{bots.length}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 dark:border-emerald-900/70 dark:bg-emerald-950/30">
              <p className="text-xs uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Online</p>
              <p className="mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">{onlineCount}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/80">
              <p className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Last Updated</p>
              <p className="mt-2 text-sm font-medium">{formatLastUpdated(lastUpdated)}</p>
            </div>
          </div>
        </header>

        {notice ? (
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
            {notice}
          </div>
        ) : null}

        {error ? (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-52 animate-pulse rounded-2xl border border-zinc-200 bg-white/80 dark:border-zinc-800 dark:bg-zinc-900/70"
              />
            ))}
          </div>
        ) : bots.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white/90 p-8 text-sm text-zinc-600 shadow-sm dark:border-zinc-800 dark:bg-zinc-950/70 dark:text-zinc-300">
            No bots were discovered. If you want offline cards for expected bots, set <code>BOT_NAMES</code> in
            your environment (example: <code>BOT_NAMES=bot1,bot2</code>).
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {bots.map((bot) => (
              <BotCard
                key={`${bot.name}-${bot.pid ?? "none"}-${bot.source}`}
                bot={bot}
                isActionBusy={Boolean(activeBotAction[bot.name])}
                onAction={handleAction}
                onViewLogs={(name) => void handleViewLogs(name)}
              />
            ))}
          </div>
        )}
      </div>

      {logsTarget ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div className="w-full max-w-3xl rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <h2 className="text-sm font-semibold">Logs: {logsTarget}</h2>
              <button
                type="button"
                onClick={() => setLogsTarget(null)}
                className="rounded-md border border-zinc-300 px-3 py-1 text-xs text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
              >
                Close
              </button>
            </div>

            <div className="max-h-[65vh] overflow-auto p-4">
              {logsLoading ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading logs...</p>
              ) : logsError ? (
                <p className="text-sm text-rose-600 dark:text-rose-300">{logsError}</p>
              ) : (
                <pre className="whitespace-pre-wrap rounded-lg bg-zinc-950 p-4 text-xs leading-relaxed text-zinc-100">
                  {logsContent || "No logs available."}
                </pre>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

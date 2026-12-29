"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import BotCard, { type BotAction } from "@/components/BotCard";
import type { BotProcess } from "@/lib/types";

interface ActionResponse {
  success?: boolean;
  message?: string;
  error?: string;
}

const POLL_INTERVAL_MS = 10_000;
const REQUEST_TIMEOUT_MS = 25_000;

function formatLastUpdated(date: Date | null): string {
  if (!date) return "Not reached yet";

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
    const response = await fetch(input, {
      ...init,
      signal: controller.signal,
    });
    // Signed out, or the password was changed: go back to the sign-in page.
    if (response.status === 401) window.location.reload();
    return response;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("No answer in time. Try again.");
    throw error;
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

export default function Dashboard() {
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

  const busy = useRef(false);

  const loadStatus = useCallback(async (silent = false) => {
    if (busy.current) return; // a slow device gets one question at a time
    busy.current = true;
    if (silent) setRefreshing(true);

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
      busy.current = false;
      setRefreshing(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void loadStatus(), 0);
    const interval = setInterval(() => {
      if (!document.hidden) void loadStatus(true);
    }, POLL_INTERVAL_MS);

    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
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

        setNotice(`${botName} was ${{ restart: "restarted", stop: "stopped", start: "started" }[action]}.`);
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

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (logsTarget) dialog.current?.showModal();
    else dialog.current?.close();
  }, [logsTarget]);

  const signOut = async () => {
    await fetch("/api/session", { method: "DELETE" });
    window.location.reload();
  };

  const onlineCount = useMemo(() => bots.filter((bot) => bot.status === "online").length, [bots]);

  const offline = bots.length - onlineCount;
  const headline = loading
    ? "Checking your bots"
    : error && !lastUpdated
      ? "Can’t reach your bots"
      : !bots.length
        ? "No bots found"
        : offline === 0
          ? `All ${bots.length} bots are running`
          : `${offline} of ${bots.length} bots ${offline === 1 ? "is" : "are"} not running`;

  return (
    <>
      <header className="top">
        <span className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/sticker.svg" width="52" height="52" alt="" />
          Bot Monitor
        </span>
        <button type="button" className="quiet" onClick={() => void signOut()}>
          Sign out
        </button>
      </header>

      <main>
        <h1 aria-live="polite">{headline}</h1>
        <div className="under">
          <p>Last checked: {formatLastUpdated(lastUpdated)}</p>
          <button type="button" className="quiet" onClick={() => void loadStatus(true)} disabled={refreshing || loading}>
            {refreshing ? "Checking" : "Check now"}
          </button>
        </div>

        {notice ? (
          <p className="note ok" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="note bad" role="alert">
            {error}
          </p>
        ) : null}

        {loading ? (
          <div className="bots" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="bot waiting" />
            ))}
          </div>
        ) : bots.length ? (
          <div className="bots">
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
        ) : error ? null : (
          <p className="empty">
            Start a bot with PM2 and it shows up here. To list bots that are not running, set <code>BOT_NAMES</code>.
          </p>
        )}
      </main>

      <dialog ref={dialog} aria-labelledby="logs-title" onClose={() => setLogsTarget(null)}>
        <div className="logs-head">
          <h2 id="logs-title">{logsTarget} logs</h2>
          <button type="button" className="quiet" onClick={() => setLogsTarget(null)}>
            Close
          </button>
        </div>
        {logsLoading ? <p>Loading the logs</p> : logsError ? <p className="note bad">{logsError}</p> : <pre tabIndex={0}>{logsContent || "No logs yet."}</pre>}
      </dialog>
    </>
  );
}

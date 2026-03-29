import type { BotProcess } from "@/lib/types";

type BotAction = "restart" | "stop";

interface BotCardProps {
  bot: BotProcess;
  isActionBusy: boolean;
  onAction: (botName: string, action: BotAction) => void;
  onViewLogs: (botName: string) => void;
}

function statusStyle(status: BotProcess["status"]): { label: string; dotClassName: string } {
  if (status === "online") {
    return { label: "Online", dotClassName: "bg-emerald-500" };
  }

  if (status === "stopped" || status === "offline" || status === "errored") {
    return { label: "Offline", dotClassName: "bg-rose-500" };
  }

  return { label: "Unknown", dotClassName: "bg-zinc-400" };
}

function metricValue(value: string | number | null, suffix = ""): string {
  if (value === null || value === undefined) {
    return "-";
  }

  return `${value}${suffix}`;
}

export default function BotCard({ bot, isActionBusy, onAction, onViewLogs }: BotCardProps) {
  const status = statusStyle(bot.status);
  const controlsEnabled = bot.source === "pm2";

  return (
    <article className="rounded-2xl border border-zinc-200/80 bg-white/90 p-5 shadow-sm backdrop-blur transition hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950/80">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">{bot.name}</h3>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Source: {bot.source === "pm2" ? "PM2" : "Process Scan"}
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 px-3 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
          <span className={`h-2.5 w-2.5 rounded-full ${status.dotClassName}`} />
          {status.label}
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Uptime</dt>
          <dd className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">{metricValue(bot.uptime)}</dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">PID</dt>
          <dd className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">{metricValue(bot.pid)}</dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">CPU</dt>
          <dd className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">{metricValue(bot.cpu, "%")}</dd>
        </div>
        <div>
          <dt className="text-zinc-500 dark:text-zinc-400">Memory</dt>
          <dd className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">{metricValue(bot.memoryMB, " MB")}</dd>
        </div>
      </dl>

      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onAction(bot.name, "restart")}
          disabled={!controlsEnabled || isActionBusy}
          className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Restart
        </button>
        <button
          type="button"
          onClick={() => onAction(bot.name, "stop")}
          disabled={!controlsEnabled || isActionBusy}
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
        >
          Stop
        </button>
        <button
          type="button"
          onClick={() => onViewLogs(bot.name)}
          className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
        >
          Logs
        </button>
      </div>

      {!controlsEnabled ? (
        <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
          Control actions are available only for PM2-managed processes.
        </p>
      ) : null}
    </article>
  );
}

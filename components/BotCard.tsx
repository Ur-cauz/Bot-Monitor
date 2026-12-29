import type { BotProcess } from "@/lib/types";

export type BotAction = "restart" | "stop" | "start";

interface BotCardProps {
  bot: BotProcess;
  isActionBusy: boolean;
  onAction: (botName: string, action: BotAction) => void;
  onViewLogs: (botName: string) => void;
}

const STATUS: Record<BotProcess["status"], { label: string; tone: string }> = {
  online: { label: "Running", tone: "ok" },
  stopped: { label: "Stopped", tone: "off" },
  offline: { label: "Not running", tone: "bad" },
  errored: { label: "Crashed", tone: "bad" },
  unknown: { label: "Unknown", tone: "off" },
};

const shown = (value: string | number | null, suffix = "") => (value === null ? "–" : `${value}${suffix}`);

export default function BotCard({ bot, isActionBusy, onAction, onViewLogs }: BotCardProps) {
  const status = STATUS[bot.status];
  const controls = bot.source === "pm2";

  return (
    <article className="bot">
      <div className="bot-head">
        <h2>{bot.name}</h2>
        <span className={`state ${status.tone}`}>{status.label}</span>
      </div>
      <dl>
        <div>
          <dt>Up for</dt>
          <dd>{shown(bot.uptime)}</dd>
        </div>
        <div>
          <dt>Processor</dt>
          <dd>{shown(bot.cpu, "%")}</dd>
        </div>
        <div>
          <dt>Memory</dt>
          <dd>{shown(bot.memoryMB, " MB")}</dd>
        </div>
      </dl>
      <div className="acts">
        {!controls ? null : bot.status === "online" ? (
          <>
            <button type="button" onClick={() => onAction(bot.name, "restart")} disabled={isActionBusy}>
              Restart
            </button>
            <button type="button" onClick={() => onAction(bot.name, "stop")} disabled={isActionBusy}>
              Stop
            </button>
          </>
        ) : (
          <button type="button" onClick={() => onAction(bot.name, "start")} disabled={isActionBusy}>
            Start
          </button>
        )}
        {controls ? (
          <button type="button" onClick={() => onViewLogs(bot.name)}>
            Logs
          </button>
        ) : (
          <p>Not started with PM2, so it can only be watched.</p>
        )}
      </div>
    </article>
  );
}

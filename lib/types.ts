export type BotStatus = "online" | "offline" | "stopped" | "errored" | "unknown";

export type BotSource = "pm2" | "process-scan";

export interface BotProcess {
  name: string;
  status: BotStatus;
  uptime: string | null;
  cpu: number | null;
  memoryMB: number | null;
  pid: number | null;
  source: BotSource;
}

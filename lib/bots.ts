import path from "node:path";

import { type BotProcess } from "@/lib/types";
import { type SSHClient } from "@/lib/ssh";

const PM2_JSON_COMMAND = "pm2 jlist";
const PROCESS_SCAN_COMMAND =
  "ps -eo pid,pcpu,rss,etime,args | grep -E '(node|bun|python)' | grep -v grep";

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function normalizePm2Status(rawStatus: string | undefined): BotProcess["status"] {
  if (!rawStatus) return "unknown";

  switch (rawStatus.toLowerCase()) {
    case "online":
      return "online";
    case "stopped":
      return "stopped";
    case "errored":
      return "errored";
    default:
      return "unknown";
  }
}

function parsePm2Output(stdout: string): BotProcess[] {
  const parsed = JSON.parse(stdout) as Array<{
    name?: string;
    pid?: number;
    pm2_env?: { status?: string; pm_uptime?: number };
    monit?: { cpu?: number; memory?: number };
  }>;

  return parsed
    .filter((item) => typeof item.name === "string" && item.name.length > 0)
    .map((item) => {
      const uptimeMs = item.pm2_env?.status === "online" && item.pm2_env.pm_uptime ? Date.now() - item.pm2_env.pm_uptime : null;

      return {
        name: item.name as string,
        status: normalizePm2Status(item.pm2_env?.status),
        uptime: uptimeMs !== null ? formatDuration(uptimeMs) : null,
        cpu: typeof item.monit?.cpu === "number" ? Number(item.monit.cpu.toFixed(1)) : null,
        memoryMB:
          typeof item.monit?.memory === "number"
            ? Number((item.monit.memory / (1024 * 1024)).toFixed(1))
            : null,
        pid: typeof item.pid === "number" ? item.pid : null,
        source: "pm2",
      } satisfies BotProcess;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function inferNameFromArgs(args: string): string {
  const sanitizedArgs = args.trim();
  if (!sanitizedArgs) return "unknown";

  const segments = sanitizedArgs.split(/\s+/);
  const scriptArg = segments.find((segment) => /\.(mjs|cjs|js|ts|py)$/i.test(segment));
  if (scriptArg) {
    return path.basename(scriptArg).replace(/\.(mjs|cjs|js|ts|py)$/i, "");
  }

  return path.basename(segments[0]);
}

function parseProcessScanOutput(stdout: string): BotProcess[] {
  const processes: BotProcess[] = [];

  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const match = trimmed.match(/^(\d+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (!match) continue;

    const [, pid, cpu, rssKb, elapsed, args] = match;

    processes.push({
      name: inferNameFromArgs(args),
      status: "online",
      uptime: elapsed ?? null,
      cpu: Number.isFinite(Number(cpu)) ? Number(Number(cpu).toFixed(1)) : null,
      memoryMB: Number.isFinite(Number(rssKb)) ? Number((Number(rssKb) / 1024).toFixed(1)) : null,
      pid: Number(pid),
      source: "process-scan",
    });
  }

  return processes.sort((a, b) => a.name.localeCompare(b.name));
}

function withExpectedOfflineBots(discovered: BotProcess[]): BotProcess[] {
  const configured = process.env.BOT_NAMES?.split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  if (!configured?.length) {
    return discovered;
  }

  const existing = new Set(discovered.map((bot) => bot.name));
  const offline = configured
    .filter((name) => !existing.has(name))
    .map(
      (name) =>
        ({
          name,
          status: "offline",
          uptime: null,
          cpu: null,
          memoryMB: null,
          pid: null,
          source: "pm2",
        }) satisfies BotProcess,
    );

  return [...discovered, ...offline].sort((a, b) => a.name.localeCompare(b.name));
}

export function validateBotName(input: unknown): string {
  if (typeof input !== "string") {
    throw new Error("Bot name must be a string.");
  }

  const normalized = input.trim();
  if (!/^[a-zA-Z0-9:_-]{1,64}$/.test(normalized)) {
    throw new Error("Invalid bot name. Allowed: letters, numbers, _, -, :, up to 64 chars.");
  }

  return normalized;
}

export function shellEscape(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export async function getBotStatus(client: SSHClient): Promise<BotProcess[]> {
  try {
    const pm2Result = await client.exec(PM2_JSON_COMMAND, 12_000);

    if (pm2Result.code === 0 && pm2Result.stdout.trim().startsWith("[")) {
      const parsedPm2 = parsePm2Output(pm2Result.stdout);
      return withExpectedOfflineBots(parsedPm2);
    }
  } catch {
    // Fall through to process scan fallback.
  }

  const processResult = await client.exec(PROCESS_SCAN_COMMAND, 12_000);
  if (processResult.code !== 0 && !processResult.stdout.trim()) {
    return withExpectedOfflineBots([]);
  }

  return withExpectedOfflineBots(parseProcessScanOutput(processResult.stdout));
}

export async function runBotAction(
  client: SSHClient,
  botName: string,
  action: "restart" | "stop" | "start",
): Promise<{ success: boolean; message: string }> {
  const escapedName = shellEscape(botName);
  const command = `pm2 ${action} ${escapedName}`;
  const result = await client.exec(command, 15_000);

  if (result.code !== 0) {
    return {
      success: false,
      message: result.stderr.trim() || result.stdout.trim() || `pm2 ${action} failed with code ${result.code}.`,
    };
  }

  return {
    success: true,
    message: result.stdout.trim() || `${botName} ${action} command executed successfully.`,
  };
}

export async function getBotLogs(
  client: SSHClient,
  botName: string,
  lineCount: number,
): Promise<string> {
  const safeLineCount = Number.isFinite(lineCount)
    ? Math.min(Math.max(Math.floor(lineCount), 10), 300)
    : 80;
  const escapedName = shellEscape(botName);
  const command = `pm2 logs ${escapedName} --nostream --lines ${safeLineCount}`;
  const result = await client.exec(command, 20_000);

  if (result.code !== 0 && !result.stdout.trim()) {
    throw new Error(result.stderr.trim() || "Unable to fetch logs.");
  }

  return (result.stdout || result.stderr).trim();
}

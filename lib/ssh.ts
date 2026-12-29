import { Client, type ConnectConfig } from "ssh2";

export interface SSHCommandResult {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: string | null;
}

export interface SSHEnvConfig {
  host: string;
  port: number;
  username: string;
  password?: string;
  privateKey?: string;
}

const SSH_READY_TIMEOUT_MS = 8_000;
const SSH_DEFAULT_EXEC_TIMEOUT_MS = 15_000;

function parseEnvInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid numeric environment variable value: ${value}`);
  }

  return parsed;
}

export function getSSHEnvConfig(): SSHEnvConfig {
  const host = process.env.SSH_HOST;
  const username = process.env.SSH_USER;
  const password = process.env.SSH_PASSWORD;
  const privateKeyRaw = process.env.SSH_PRIVATE_KEY;

  if (!host) {
    throw new Error("Missing SSH_HOST environment variable.");
  }

  if (!username) {
    throw new Error("Missing SSH_USER environment variable.");
  }

  if (!password && !privateKeyRaw) {
    throw new Error("Provide SSH_PASSWORD or SSH_PRIVATE_KEY environment variable.");
  }

  return {
    host,
    port: parseEnvInt(process.env.SSH_PORT, 22),
    username,
    password,
    privateKey: privateKeyRaw?.replace(/\\n/g, "\n"),
  };
}

export class SSHClient {
  private readonly client = new Client();
  private isConnected = false;

  constructor(private readonly config: SSHEnvConfig) {}

  async connect(): Promise<void> {
    if (this.isConnected) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const connectionConfig: ConnectConfig = {
        host: this.config.host,
        port: this.config.port,
        username: this.config.username,
        readyTimeout: SSH_READY_TIMEOUT_MS,
      };

      if (this.config.privateKey) {
        connectionConfig.privateKey = this.config.privateKey;
      } else {
        connectionConfig.password = this.config.password;
      }

      const onReady = () => {
        cleanup();
        this.isConnected = true;
        resolve();
      };

      const onError = (error: Error) => {
        cleanup();
        reject(/handshake|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|ENOTFOUND/.test(error.message) ? new Error("The device did not answer. Check that it is on, online and running its SSH server.") : error);
      };

      const onClose = () => {
        this.isConnected = false;
      };

      const cleanup = () => {
        this.client.off("ready", onReady);
        this.client.off("error", onError);
      };

      this.client.once("ready", onReady);
      this.client.once("error", onError);
      this.client.on("close", onClose);

      this.client.connect(connectionConfig);
    });
  }

  async exec(command: string, timeoutMs = SSH_DEFAULT_EXEC_TIMEOUT_MS): Promise<SSHCommandResult> {
    if (!this.isConnected) {
      throw new Error("SSH client is not connected.");
    }

    return new Promise<SSHCommandResult>((resolve, reject) => {
      let stdout = "";
      let stderr = "";
      let settled = false;
      let timer: NodeJS.Timeout | undefined;

      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
        }
        fn();
      };

      this.client.exec(command, (execError, stream) => {
        if (execError) {
          done(() => reject(execError));
          return;
        }

        timer = setTimeout(() => {
          done(() => {
            stream.close();
            reject(new Error(`SSH command timed out after ${timeoutMs}ms.`));
          });
        }, timeoutMs);

        let exitCode: number | null = null;
        let exitSignal: string | null = null;

        stream.on("close", (code: number | null, signal: string | null) => {
          exitCode = code;
          exitSignal = signal;

          done(() => {
            resolve({ stdout, stderr, code: exitCode, signal: exitSignal });
          });
        });

        stream.on("data", (chunk: Buffer) => {
          stdout += chunk.toString("utf8");
        });

        stream.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString("utf8");
        });

        stream.on("error", (streamError: Error) => {
          done(() => reject(streamError));
        });
      });
    });
  }

  dispose(): void {
    this.isConnected = false;
    this.client.end();
  }
}

export async function withSSHClient<T>(
  work: (client: SSHClient) => Promise<T>,
): Promise<T> {
  const client = new SSHClient(getSSHEnvConfig());

  try {
    await client.connect();
    return await work(client);
  } finally {
    client.dispose();
  }
}

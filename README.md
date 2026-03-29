# Termux Bot Monitor Dashboard

Production-ready Next.js dashboard + API service for monitoring and controlling Termux bot processes over SSH.

## Stack

- Frontend: Next.js App Router + TailwindCSS
- Backend: Next.js API routes (`runtime = "nodejs"`)
- SSH: `ssh2`
- State: React hooks
- Deployment target: Vercel

## Features

- Reusable SSH service layer in `lib/ssh.ts`
- Bot detection via `pm2 jlist` with process-scan fallback
- API routes:
- `GET /api/status`
- `POST /api/restart` (`restart`, `stop`, `start`)
- `GET /api/logs` for recent PM2 logs
- Dashboard UI:
- Bot cards with status, uptime, CPU, memory, PID
- Restart / Stop controls
- Live refresh every 7 seconds
- Loading, error, and success feedback

## Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Required:

```env
SSH_HOST=
SSH_PORT=22
SSH_USER=
SSH_PASSWORD=
```

Optional:

```env
SSH_PRIVATE_KEY="-----BEGIN OPENSSH PRIVATE KEY-----\n...\n-----END OPENSSH PRIVATE KEY-----"
BOT_NAMES=bot1,bot2
```

`BOT_NAMES` lets the dashboard show expected bots as `offline` when they are not currently running.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## API Contracts

### `GET /api/status`

Response example:

```json
[
  {
    "name": "bot1",
    "status": "online",
    "uptime": "1d 3h",
    "cpu": 1.2,
    "memoryMB": 98.4,
    "pid": 1234,
    "source": "pm2"
  }
]
```

### `POST /api/restart`

Request body:

```json
{
  "name": "bot1",
  "action": "restart"
}
```

Supported actions: `restart`, `stop`, `start`.

### `GET /api/logs?name=bot1&lines=120`

Returns recent PM2 logs for the selected bot.

## Deploying to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the project in Vercel.
3. Add environment variables in Vercel Project Settings:
- `SSH_HOST`
- `SSH_PORT`
- `SSH_USER`
- `SSH_PASSWORD` or `SSH_PRIVATE_KEY`
- Optional: `BOT_NAMES`
4. Deploy.

## Termux Host Requirements

- SSH server running and reachable from Vercel.
- PM2 installed for full process management:

```bash
npm install -g pm2
pm2 start bot1.js --name bot1
pm2 save
```

If PM2 is unavailable, status falls back to process scanning and control buttons are disabled for non-PM2 processes.

# Bot Monitor

My bots run on an old Android phone. This is the page I use to see if they're still alive, read their logs, and restart, stop or start them.

![Four sample bots: two running, one stopped, one not running](docs/bot-monitor.png)

The phone runs [Termux](https://termux.dev) and keeps the bots going with [PM2](https://pm2.keymetrics.io). While the page is open, its server asks the phone over SSH every ten seconds. The SSH login never reaches your browser. Without PM2 you'll still see Node, Bun and Python programs, but you can only watch them.

## On the phone

```bash
pkg install openssh nodejs
npm install -g pm2
passwd   # a long password you don't use anywhere else
sshd     # listens on port 8022
pm2 start my-bot.js --name my-bot
pm2 save
```

## On the computer

```bash
npm install
cp .env.example .env.local
npm run dev
```

Fill in `.env.local` before you start it:

- `DASHBOARD_PASSWORD` opens the page. It needs 12 characters or more, and without it nobody gets in.
- `SSH_HOST`, `SSH_PORT` and `SSH_USER` say where the phone is. Termux uses port 8022.
- `SSH_PASSWORD` or `SSH_PRIVATE_KEY` logs in to it. Use a key if you can.
- `BOT_NAMES` is optional: bots to list even when they're not running, like `bot1,bot2`.

The simplest place to run it is a computer on the same network as the phone. It works on Vercel too, but then the phone has to be reachable from the internet, so think twice and use a key.

`npm run build && npm test` tries the whole thing against a pretend phone.

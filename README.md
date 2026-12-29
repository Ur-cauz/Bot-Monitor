# Bot Monitor

A small web page that shows whether my bots are running, and lets me restart, stop or start them and read their logs. The bots run on an Android phone in [Termux](https://termux.dev), and the page reaches the phone over SSH.

![Bot Monitor with four sample bots: two running, one stopped and one not running](docs/bot-monitor.png)

*Sample bots, not real ones.*

## How it works

The page asks its own server for the list every ten seconds while it is open. The server connects to the phone over SSH, runs a [PM2](https://pm2.keymetrics.io) command and sends back the result. The SSH login stays on the server and never reaches the browser.

If PM2 is not installed, the page still lists running Node, Bun and Python programs, but you can only watch those.

## Set it up

On the phone, in Termux:

```bash
pkg install openssh nodejs
npm install -g pm2
passwd   # a long password that you use nowhere else
sshd     # listens on port 8022
pm2 start my-bot.js --name my-bot
pm2 save
```

On the computer:

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run dev
```

| Setting | What it is |
|---|---|
| `DASHBOARD_PASSWORD` | Opens the page. At least 12 characters. **Without it, nobody can sign in.** |
| `SSH_HOST`, `SSH_PORT`, `SSH_USER` | Where the phone is. Termux uses port 8022. |
| `SSH_PASSWORD` or `SSH_PRIVATE_KEY` | How to log in to it. A key is the better choice. |
| `BOT_NAMES` | Optional. Bots to show even when they are not running, such as `bot1,bot2`. |

To host it on Vercel, import the repo, add the same settings there and deploy. The phone must be reachable from the internet for that, so use a key or a long password.

## Security

- Every request that touches the phone needs a signed-in session, and is refused before any SSH connection is made.
- The session cookie cannot be read by scripts, is only sent over HTTPS, and lasts 30 days. Changing the password signs every device out.
- Wrong passwords are slowed down and limited. That limit is kept in memory, so a long password still matters most.
- Bot names are checked and quoted before they reach the phone.

## Check it

```bash
npm run build
npm test
```

The test runs the real app against a pretend phone on your own computer: signing in, forged sessions, status, start, stop, logs and bad input.

## Licence

[MIT](LICENSE)

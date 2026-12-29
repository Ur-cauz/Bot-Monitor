// End-to-end check of the API against a pretend device: a local SSH server that answers a few PM2 commands.
// Run `npm run build` first, then `npm test`. Nothing leaves this computer.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import ssh2 from "ssh2";

const PORT = 3199;
const PASSWORD = "only-for-this-test";
const base = `http://127.0.0.1:${PORT}`;
const bots = { music: "online", welcome: "online", backup: "stopped" };
const commands = [];

const device = new ssh2.Server({ hostKeys: [ssh2.utils.generateKeyPairSync("ed25519").private] }, (client) => {
  client.on("error", () => {});
  client.on("authentication", (ctx) => (ctx.method === "password" && ctx.password === "device" ? ctx.accept() : ctx.reject()));
  client.on("ready", () =>
    client.on("session", (accept) =>
      accept().on("exec", (acceptExec, _reject, { command }) => {
        commands.push(command);
        const stream = acceptExec();
        const action = /^pm2 (restart|stop|start) '([\w:-]+)'$/.exec(command);
        let code = 0;
        if (command === "pm2 jlist") {
          stream.write(JSON.stringify(Object.entries(bots).map(([name, status], i) => ({ name, pid: 4000 + i, pm2_env: { status, pm_uptime: Date.now() - (i + 2) * 5e6 }, monit: { cpu: status === "online" ? 1.4 + i : 0, memory: status === "online" ? (62 + i * 21) * 1048576 : 0 } }))));
        } else if (command.startsWith("pm2 logs ")) stream.write("Ready\nConnected to 3 servers\n");
        else if (action && bots[action[2]]) {
          bots[action[2]] = action[1] === "stop" ? "stopped" : "online";
          stream.write(`${action[2]}: ${action[1]} done`);
        } else code = 1;
        stream.exit(code);
        stream.end();
      }),
    ),
  );
});
await new Promise((resolve) => device.listen(0, "127.0.0.1", resolve));

let app;
async function startApp(password) {
  app = spawn("node_modules/.bin/next", ["start", "--hostname", "127.0.0.1", "--port", String(PORT)], {
    env: { ...process.env, DASHBOARD_PASSWORD: password, SSH_HOST: "127.0.0.1", SSH_PORT: String(device.address().port), SSH_USER: "phone", SSH_PASSWORD: "device", SSH_PRIVATE_KEY: "", BOT_NAMES: "music,quiz" },
    stdio: "ignore",
  });
  for (let i = 0; i < 80; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("The app did not start. Did you run the build?");
}
async function stopApp() {
  const closed = new Promise((resolve) => app.once("exit", resolve));
  app.kill();
  await closed;
}
const post = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
const routes = (headers = {}) => [fetch(`${base}/api/status`, { headers }), fetch(`${base}/api/logs?name=music`, { headers }), ...["restart", "stop", "start"].map((action) => post("/api/restart", { name: "music", action }, headers))];
const allRefused = async (headers, why) => {
  for (const response of await Promise.all(routes(headers))) assert.equal(response.status, 401, why);
  assert.equal(commands.length, 0, `${why}: the device must not be contacted`);
};

try {
  for (const weak of ["", "short"]) {
    await startApp(weak);
    await allRefused({}, "no usable password set");
    assert.equal((await post("/api/session", { password: weak })).status, 503);
    assert.match(await (await fetch(base)).text(), /locked until it has a password/);
    await stopApp();
  }

  await startApp(PASSWORD);
  await allRefused({}, "no session");
  await allRefused({ Cookie: "bot-monitor-session=9999999999999." + "0".repeat(64) }, "made-up session");
  assert.equal((await post("/api/session", { password: "wrong" }, { "x-forwarded-for": "10.0.0.1" })).status, 401);
  assert.equal((await post("/api/session", { password: { length: 99 } }, { "x-forwarded-for": "10.0.0.1" })).status, 401);

  const signedIn = await post("/api/session", { password: PASSWORD });
  assert.equal(signedIn.status, 200);
  const setCookie = signedIn.headers.get("set-cookie");
  for (const flag of [/HttpOnly/i, /Secure/i, /SameSite=strict/i]) assert.match(setCookie, flag);
  const Cookie = setCookie.split(";")[0];
  await allRefused({ Cookie: Cookie.replace(/=\d{13}/, "=9999999999999") }, "session with a changed date");

  const list = await (await fetch(`${base}/api/status`, { headers: { Cookie } })).json();
  assert.deepEqual(list.map((bot) => [bot.name, bot.status]), [["backup", "stopped"], ["music", "online"], ["quiz", "offline"], ["welcome", "online"]]);
  assert.equal((await post("/api/restart", { name: "music", action: "stop" }, { Cookie })).status, 200);
  assert.equal(bots.music, "stopped");
  assert.equal((await post("/api/restart", { name: "music", action: "start" }, { Cookie })).status, 200);
  assert.equal(bots.music, "online");
  assert.match((await (await fetch(`${base}/api/logs?name=music`, { headers: { Cookie } })).json()).logs, /Connected/);
  const before = commands.length;
  assert.equal((await post("/api/restart", { name: "music; reboot", action: "restart" }, { Cookie })).status, 400);
  assert.equal((await post("/api/restart", { name: "music", action: "delete" }, { Cookie })).status, 400);
  assert.equal(commands.length, before);

  let last;
  for (let i = 0; i < 9; i++) last = await post("/api/session", { password: "guess" }, { "x-forwarded-for": "10.0.0.2" });
  assert.equal(last.status, 429);
  await stopApp();

  await startApp("a-different-password");
  commands.length = 0;
  await allRefused({ Cookie }, "session from before the password changed");

  if (process.env.HOLD) {
    await stopApp();
    await startApp(PASSWORD);
    console.log(`Holding ${base} open for ${process.env.HOLD} seconds`);
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.HOLD) * 1000));
  }
  console.log("PASS: locked without a password, sign-in, forged and old sessions, wrong-try limit, status, stop, start, logs and bad input.");
} finally {
  await stopApp();
  device.close();
}
process.exit(0);

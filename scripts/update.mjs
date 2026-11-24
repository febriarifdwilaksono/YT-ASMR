// Updates this AuraFlow install from GitHub and restarts it. Started by the Update button (lib/server/update.ts), runs
// apart from the server:  node scripts/update.mjs <server pid> <port>
// Waits until no video is queued or rendering, keeps the old build, and puts everything back if any step fails.
import fs from "fs";
import path from "path";
import net from "net";
import { spawn, spawnSync } from "child_process";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const pid = Number(process.argv[2]), port = Number(process.argv[3]) || 3000;
const STATE = path.join("data", "update.json"), LOG = path.join("data", "update.log");
const GENERATED = ["tsconfig.json", "next-env.d.ts", "package-lock.json"]; // rewritten by next/npm, safe to restore
const win = process.platform === "win32";
const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", NO_COLOR: "1", FORCE_COLOR: "0" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${m}\n`);
const state = (s) => { fs.writeFileSync(STATE + ".tmp", JSON.stringify({ runner: process.pid, at: Date.now(), ...s })); fs.renameSync(STATE + ".tmp", STATE); log(`${s.state} ${s.step || ""} ${s.error || ""}`); };
const step = (s) => state({ state: "running", step: s });

function sh(cmd, args, extra = {}, what = `${path.basename(cmd)} ${args[0]}`) {
  log(`> ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { encoding: "utf8", env: { ...env, ...extra }, windowsHide: true, maxBuffer: 64e6 });
  const out = ((r.stdout || "") + (r.stderr || "") + (r.error ? String(r.error) : "")).replace(/\x1b\[[0-9;]*m/g, "");
  log(out.slice(-4000));
  if (r.status !== 0) throw new Error(`${what} failed (details in data/update.log)`);
  return (r.stdout || "").trim();
}
const git = (...a) => sh("git", a);
const npmCi = () => (win ? sh("cmd", ["/d", "/c", "npm ci --include=dev --no-audit --no-fund"]) : sh("npm", ["ci", "--include=dev", "--no-audit", "--no-fund"]));
const build = () => { fs.rmSync(".next-new", { recursive: true, force: true }); sh(process.execPath, ["node_modules/next/dist/bin/next", "build"], { NEXT_DIST_DIR: ".next-new" }, "building the new version"); restoreGenerated(); };
const restoreGenerated = () => { for (const f of GENERATED) { try { git("checkout", "--", f); } catch { /* not tracked */ } } };
const listening = () => new Promise((res) => { const s = net.connect({ port, host: "127.0.0.1" }); s.on("connect", () => { s.destroy(); res(true); }); s.on("error", () => res(false)); });

const busy = () => {
  const f = path.join("data", "db.json");
  if (!fs.existsSync(f)) return 0;
  const d = JSON.parse(fs.readFileSync(f, "utf8"));
  return Object.values(d.jobs || {}).filter((j) => j.status === "queued" || j.status === "running").length;
};
async function waitIdle() {
  const until = Date.now() + 24 * 3600e3;
  for (;;) {
    let n = 1;
    try { n = busy(); if (!n) { await sleep(5000); n = busy(); } } catch { /* file being written: look again */ }
    if (!n) return;
    if (Date.now() > until) throw new Error("videos were still queued or rendering after 24 hours; try again when the queue is empty");
    step(`Waiting for ${n} video(s) to finish`);
    await sleep(15000);
  }
}
async function stopServer() {
  try { process.kill(pid); } catch { /* already gone */ }
  for (let i = 0; i < 30; i++) { if (!(await listening())) return; await sleep(1000); }
  throw new Error("the running server could not be stopped");
}
async function move(a, b) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(a, b); return; }
    catch (e) { if (i > 20) throw e; await sleep(1000); } // Windows keeps files locked for a moment
  }
}
async function start() {
  if (await listening()) return; // a process manager was faster
  if (win && !process.env.AURAFLOW_HEADLESS) {
    // a normal window the user can see and close, like start.ps1 gives
    spawn("cmd", ["/d", "/s", "/c", 'start "AuraFlow" cmd /k npm start'], { cwd: root, env, detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
  } else {
    const out = fs.openSync(path.join("data", "server.log"), "a");
    spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { cwd: root, env, detached: true, stdio: ["ignore", out, out], windowsHide: true }).unref();
  }
}
async function healthy() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/login`); if (r.status === 200) return true; } catch { /* not up yet */ }
    await sleep(2000);
  }
  return false;
}

let old = "", deps = false, stopped = false, swapped = false, moved = false;
try {
  fs.writeFileSync(LOG, "");
  step("Downloading the update");
  restoreGenerated();
  if (git("status", "--porcelain", "-uno")) throw new Error("files of the app were changed on this computer; the update would overwrite them");
  old = git("rev-parse", "HEAD");
  git("fetch", "origin", "+refs/heads/main:refs/remotes/origin/main");
  git("merge", "--ff-only", "refs/remotes/origin/main"); moved = true;
  const now = git("rev-parse", "HEAD");
  deps = !fs.existsSync("node_modules") || git("diff", "--name-only", old, now).split("\n").some((f) => /^package(-lock)?\.json$/.test(f.trim()));
  if (!deps) { step("Building the new version"); build(); } // the old version keeps running meanwhile
  await waitIdle();
  step("Restarting");
  stopped = true;
  await stopServer();
  if (deps) { step("Installing packages"); npmCi(); step("Building the new version"); build(); step("Restarting"); }
  fs.rmSync(".next-old", { recursive: true, force: true });
  if (fs.existsSync(".next")) await move(".next", ".next-old");
  swapped = true;
  await move(".next-new", ".next");
  await start();
  if (!(await healthy())) throw new Error("the new version did not start");
  try { fs.rmSync(".next-old", { recursive: true, force: true }); } catch { /* cleaned next time */ }
  state({ state: "done", commit: now });
} catch (e) {
  log(`ROLLBACK after: ${e.stack || e}`);
  let note = "";
  try {
    if (moved && old) git("reset", "--keep", old);
    if (stopped) {
      // a half-started new version may still be running from .next
      if (swapped && fs.existsSync(".next-old")) {
        if (await listening() && win) sh("powershell", ["-NoProfile", "-Command", `Get-NetTCPConnection -LocalPort ${port} -State Listen | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force }`]);
        fs.rmSync(".next-new", { recursive: true, force: true });
        if (fs.existsSync(".next")) await move(".next", ".next-new");
        await move(".next-old", ".next");
      }
      if (deps) npmCi();
      await start();
      note = (await healthy()) ? " The previous version is running again." : " Start the app again with npm start.";
    } else note = " Nothing was changed.";
  } catch (x) { note = ` Going back also failed (${x.message}); see data/update.log.`; }
  state({ state: "error", error: `Update failed: ${e.message}.${note}` });
}

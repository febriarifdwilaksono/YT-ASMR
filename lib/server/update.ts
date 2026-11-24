import fs from "fs";
import path from "path";
import { execFile, spawn } from "child_process";
import { promisify } from "util";
import type { NextRequest } from "next/server";
import { currentUser, HttpError } from "./auth";
import { db } from "./db";

/**
 * One-click update from GitHub, for a personal install (git clone, http://localhost, local JSON database). It runs new
 * code on this computer, so only the install's first owner (SEED_EMAIL) may use it: workspace Owner is not enough,
 * because anyone signed in can create a workspace and own it.
 */
const ROOT = process.cwd();
const STATE = path.join(ROOT, "data", "update.json");
const BUILD = process.env.BUILD_COMMIT || ""; // commit this build was made from (next.config.mjs)
const REF = "refs/remotes/origin/main";
const execFileAsync = promisify(execFile);
const git = async (...args: string[]) =>
  (await execFileAsync("git", args, { cwd: ROOT, timeout: 60e3, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } })).stdout.trim();

export interface UpdateStatus {
  supported: boolean; reason?: string; current: string; behind: number; commits: { text: string; at: string }[];
  checkedAt: number; checkError?: string; run?: { state: "running" | "done" | "error"; step?: string; error?: string; at: number };
}

export async function requireInstallOwner(req: NextRequest) {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, "Not signed in");
  const owner = process.env.SEED_EMAIL?.trim().toLowerCase();
  if (!owner || u.email.toLowerCase() !== owner) throw new HttpError(403, "Only the owner of this AuraFlow install can update it.");
}

function runState(): UpdateStatus["run"] {
  try {
    const s = JSON.parse(fs.readFileSync(STATE, "utf8"));
    if (s.state === "running") {
      try { process.kill(s.runner, 0); } catch { return { state: "error", error: "The update stopped halfway. See data/update.log, then try again.", at: s.at }; }
    }
    return { state: s.state, step: s.step, error: s.error, at: s.at };
  } catch { return undefined; }
}

const unsupported = (): string | null =>
  !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(process.env.APP_URL || "") ? "One-click update is for installs on your own computer. On a server, use docker compose (DEPLOY.md)."
  : process.env.DATABASE_URL ? "One-click update works with the local database only."
  : !fs.existsSync(path.join(ROOT, ".git")) ? "This copy was not made with git clone, so it cannot update itself. Clone the repository once (README)."
  : null;

let cache: { at: number; status: UpdateStatus } | null = null;
let checking: Promise<UpdateStatus> | null = null;

async function check(): Promise<UpdateStatus> {
  const s: UpdateStatus = { supported: true, current: BUILD.slice(0, 7), behind: 0, commits: [], checkedAt: Date.now() };
  const no = unsupported();
  if (no) return { ...s, supported: false, reason: no };
  try { await git("fetch", "origin", `+refs/heads/main:${REF}`); }
  catch (e) {
    const m = ((e as { stderr?: string }).stderr || (e as Error).message).trim().split("\n").pop() || "";
    s.checkError = /auth|credential|could not read|403|not found/i.test(m) ? "GitHub did not accept this computer's sign-in. Run \"git pull\" once in the app folder and sign in." : `Could not reach GitHub: ${m.slice(0, 160)}`;
  }
  try {
    const head = await git("rev-parse", "HEAD");
    const base = /^[0-9a-f]{40}$/.test(BUILD) && (await git("cat-file", "-t", BUILD).catch(() => "")) ? BUILD : head;
    s.current = base.slice(0, 7);
    s.behind = Number(await git("rev-list", "--count", `${base}..${REF}`));
    if (s.behind) {
      s.commits = (await git("log", "-n", "15", "--format=%cI%x09%s", `${base}..${REF}`)).split("\n").map((l) => ({ at: l.split("\t")[0], text: l.split("\t").slice(1).join(" ") }));
      const ff = await git("merge-base", "--is-ancestor", "HEAD", REF).then(() => true, () => false);
      if (!ff) { s.supported = false; s.reason = "This copy has its own commits that are not on GitHub, so it cannot update itself."; }
    }
  } catch (e) { s.checkError ??= (e as Error).message.slice(0, 160); }
  return s;
}

/** Status for the UI. GitHub is asked at most every 15 minutes, or now with `force`. */
export async function updateStatus(force = false): Promise<UpdateStatus> {
  if (!cache || Date.now() - cache.at > 15 * 60e3 || (force && Date.now() - cache.at > 5000)) {
    checking ??= check().finally(() => { checking = null; });
    cache = { at: Date.now(), status: await checking };
  }
  return { ...cache.status, run: runState() };
}

/** Environment for the updater: without Next's own variables and without .env values (the new server reads .env itself). */
export function cleanEnv(env: NodeJS.ProcessEnv, dotenv: string): NodeJS.ProcessEnv {
  const own = new Set(Array.from(dotenv.matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm), (m) => m[1]));
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) if (!own.has(k) && k !== "NODE_ENV" && !/^(__NEXT|NEXT_|npm_)/.test(k)) out[k] = v;
  return out as NodeJS.ProcessEnv;
}

let starting = false;
export async function startUpdate(port: number) {
  if (starting || runState()?.state === "running") throw new HttpError(409, "An update is already running.");
  starting = true;
  try {
    const s = await updateStatus(true);
    if (!s.supported) throw new HttpError(400, s.reason || "Update is not available.");
    if (s.checkError) throw new HttpError(502, s.checkError);
    if (!s.behind) throw new HttpError(400, "This is already the latest version.");
    let dotenv = "";
    for (const f of [".env", ".env.local", ".env.production", ".env.production.local"]) { try { dotenv += fs.readFileSync(path.join(ROOT, f), "utf8") + "\n"; } catch { /* not there */ } }
    const p = spawn(process.execPath, [path.join(ROOT, "scripts", "update.mjs"), String(process.pid), String(port)], { cwd: ROOT, env: cleanEnv(process.env, dotenv), detached: true, stdio: "ignore", windowsHide: true });
    await new Promise<void>((res, rej) => { p.once("spawn", () => res()); p.once("error", rej); });
    p.unref();
    fs.writeFileSync(STATE, JSON.stringify({ state: "running", step: "Starting", runner: p.pid, at: Date.now() }));
    const active = (await Promise.all((await db.workspaces()).map((w) => db.jobs(w.id, 1000)))).flat().filter((j) => j.status === "queued" || j.status === "running").length;
    return { ok: true, waitingFor: active };
  } finally { starting = false; }
}

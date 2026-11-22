import fs from "fs";
import path from "path";
import { CHANNELS, WORKSPACES } from "@/lib/data";
import { defaultSettings, type Job, type Role, type Settings, type Store, type User, type Workspace, type WsChannel, type Notification, type Billing, type AuthToken } from "./db-types";

/** Single-file JSON store for local development (one server only). Set DATABASE_URL to use Postgres instead. */
interface DB { tokens: AuthToken[]; billing: Record<string, Billing>; stripeEvents: string[]; notifications: Notification[]; users: User[]; memberships: { userId: string; workspaceId: string; role: Role }[]; workspaces: Workspace[]; channels: WsChannel[]; jobs: Job[]; settings: Record<string, Settings> }

const FILE = path.join(process.cwd(), "data", "db.json");
const g = globalThis as unknown as { __db?: DB; __dbTimer?: NodeJS.Timeout | null; __dbHooks?: boolean; __dbBak?: number };

function load(): DB {
  if (g.__db) return g.__db;
  if (fs.existsSync(FILE)) {
    try { g.__db = JSON.parse(fs.readFileSync(FILE, "utf8")); }
    catch (e) {
      // a damaged file (e.g. power loss on an old version): fall back to the last good backup instead of failing every request
      if (!fs.existsSync(FILE + ".bak")) throw e;
      console.error("[db] data/db.json is damaged (" + (e as Error).message + "), loading data/db.json.bak");
      fs.copyFileSync(FILE, FILE + ".damaged-" + Date.now());
      g.__db = JSON.parse(fs.readFileSync(FILE + ".bak", "utf8"));
    }
  } else {
    // A fresh install starts empty (ensureSeed creates "My Studio"); DEMO_DATA=1 loads the sample channels instead.
    const demo = process.env.DEMO_DATA === "1";
    g.__db = { tokens: [], billing: {}, stripeEvents: [], notifications: [], users: [], memberships: [],
      workspaces: demo ? WORKSPACES : [], channels: demo ? CHANNELS.map((c, i) => ({ ...c, workspaceId: i < 8 ? "w1" : "w2" })) : [], jobs: [], settings: {} };
  }
  const d = g.__db!;
  d.users ||= []; d.memberships ||= []; d.notifications ||= []; d.billing ||= {}; d.stripeEvents ||= []; d.tokens ||= [];
  return d;
}
/**
 * Crash-safe write: the JSON goes to a temp file, is flushed to disk, then renamed over db.json (an atomic replace), so
 * a power cut or a killed process never leaves a half-written database. A copy of the previous good file is kept as
 * db.json.bak (refreshed at most every 10 minutes).
 */
function writeNow() {
  if (g.__dbTimer) { clearTimeout(g.__dbTimer); g.__dbTimer = null; }
  if (!g.__db) return;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  if (fs.existsSync(FILE) && Date.now() - (g.__dbBak || 0) > 10 * 60e3) { try { fs.copyFileSync(FILE, FILE + ".bak"); g.__dbBak = Date.now(); } catch { /* backup is best effort */ } }
  const tmp = FILE + ".tmp";
  const fd = fs.openSync(tmp, "w");
  try { fs.writeSync(fd, JSON.stringify(g.__db, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, FILE);
}
function save() {
  if (!g.__dbHooks) {
    // flush pending changes (e.g. a just-submitted kie.ai task id) when the server is stopped with Ctrl+C or closed
    g.__dbHooks = true;
    process.on("exit", () => { try { writeNow(); } catch { /* exiting */ } });
    for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(sig, () => { try { writeNow(); } catch { /* exiting */ } process.exit(0); });
  }
  if (g.__dbTimer) return;
  g.__dbTimer = setTimeout(() => { try { writeNow(); } catch (e) { console.error("[db] save failed:", (e as Error).message); } }, 200);
}
const clean = <T extends object>(o: T) => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o; };
const countMembers = (ws: string) => load().memberships.filter((m) => m.workspaceId === ws).length;

export const jsonStore: Store = {
  kind: "json",
  async workspaces() { return load().workspaces.map((w) => ({ ...w, members: countMembers(w.id) })); },
  async workspace(id) { const w = load().workspaces.find((x) => x.id === id); return w && { ...w, members: countMembers(id) }; },
  async addWorkspace(w) { load().workspaces.push(w); save(); return w; },
  async userCount() { return load().users.length; },
  async userById(id) { return load().users.find((u) => u.id === id); },
  async userByEmail(email) { return load().users.find((u) => u.email === email.toLowerCase().trim()); },
  async addUser(u) { load().users.push(u); save(); return u; },
  async updateUser(id, patch) { const u = load().users.find((x) => x.id === id); if (u) { Object.assign(u, patch); save(); } },
  async addToken(t) { load().tokens.push(t); save(); },
  async tokenByHash(h) { return load().tokens.find((t) => t.tokenHash === h); },
  async consumeToken(h) {
    const t = load().tokens.find((x) => x.tokenHash === h && !x.usedAt && !x.revokedAt && x.expiresAt > Date.now());
    if (!t) return undefined; t.usedAt = Date.now(); save(); return t;
  },
  async pendingInvites(ws) { return load().tokens.filter((t) => t.kind === "invite" && t.workspaceId === ws && !t.usedAt && !t.revokedAt && t.expiresAt > Date.now()).sort((a, b) => b.createdAt - a.createdAt); },
  async revokeToken(id) { const t = load().tokens.find((x) => x.id === id); if (t && !t.usedAt) { t.revokedAt = Date.now(); save(); } },
  async revokeTokensFor(kind, email, ws) { for (const t of load().tokens) if (t.kind === kind && t.email === email && (!ws || t.workspaceId === ws) && !t.usedAt && !t.revokedAt) t.revokedAt = Date.now(); save(); },
  async countTokensSince(kind, email, since) { return load().tokens.filter((t) => t.kind === kind && t.email === email && t.createdAt > since).length; },
  async memberships(userId) { return load().memberships.filter((m) => m.userId === userId); },
  async members(ws) {
    const d = load();
    return d.memberships.filter((m) => m.workspaceId === ws).map((m) => ({ ...m, user: d.users.find((u) => u.id === m.userId)! })).filter((m) => m.user);
  },
  async role(userId, ws) { return load().memberships.find((m) => m.userId === userId && m.workspaceId === ws)?.role; },
  async setMember(userId, ws, role) {
    const d = load(); d.memberships = d.memberships.filter((m) => !(m.userId === userId && m.workspaceId === ws));
    if (role) d.memberships.push({ userId, workspaceId: ws, role });
    save();
  },
  async channels(ws) { return load().channels.filter((c) => c.workspaceId === ws); },
  async channel(id) { return load().channels.find((c) => c.id === id); },
  async addChannel(c) { load().channels.push(c); save(); return c; },
  async updateChannel(id, patch) { const c = load().channels.find((x) => x.id === id); if (c) { clean(Object.assign(c, patch)); save(); } return c; },
  async deleteWorkspace(id) {
    const d = load();
    d.workspaces = d.workspaces.filter((w) => w.id !== id);
    d.memberships = d.memberships.filter((m) => m.workspaceId !== id);
    d.channels = d.channels.filter((c) => c.workspaceId !== id);
    d.jobs = d.jobs.filter((j) => j.workspaceId !== id);
    d.notifications = d.notifications.filter((n) => n.workspaceId !== id);
    d.tokens = d.tokens.filter((t) => t.workspaceId !== id);
    delete d.settings[id]; delete d.billing[id];
    save();
  },
  async deleteUser(id) {
    const d = load(); const u = d.users.find((x) => x.id === id);
    d.users = d.users.filter((x) => x.id !== id);
    d.memberships = d.memberships.filter((m) => m.userId !== id);
    if (u) d.tokens = d.tokens.filter((t) => t.email !== u.email || t.kind === "invite");
    save();
  },
  async deleteJob(id) { const d = load(); d.jobs = d.jobs.filter((j) => j.id !== id); save(); },
  async deleteChannel(id) { const d = load(); d.channels = d.channels.filter((c) => c.id !== id); save(); },
  async jobs(ws, limit = 200) { return load().jobs.filter((j) => j.workspaceId === ws).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit); },
  async job(id) { return load().jobs.find((j) => j.id === id); },
  async addJob(j) { load().jobs.push(j); save(); return j; },
  async saveJob(j) {
    const d = load(); const i = d.jobs.findIndex((x) => x.id === j.id);
    if (i < 0) return; // deleted meanwhile (e.g. Delete pressed while the worker was finishing): don't bring it back
    j.updatedAt = Date.now(); d.jobs[i] = j; save();
  },
  async claimJob(worker, opts = {}) {
    const ex = new Set(opts.excludeWorkspaces || []), pr = new Set(opts.priorityWorkspaces || []);
    const j = load().jobs.filter((x) => x.status === "queued" && !ex.has(x.workspaceId))
      .sort((a, b) => Number(pr.has(b.workspaceId)) - Number(pr.has(a.workspaceId)) || a.createdAt - b.createdAt)[0];
    if (!j) return null;
    j.status = "running"; j.worker = worker; j.updatedAt = Date.now(); save();
    return j;
  },
  async runningCounts() { const c: Record<string, number> = {}; for (const j of load().jobs) if (j.status === "running") c[j.workspaceId] = (c[j.workspaceId] || 0) + 1; return c; },
  async queuedWorkspaces() { return Array.from(new Set(load().jobs.filter((j) => j.status === "queued").map((j) => j.workspaceId))); },
  async requeueOrphans(host, workerId) {
    const ids: string[] = [];
    for (const j of load().jobs) if (j.status === "running" && j.worker?.startsWith(host + ":") && j.worker !== workerId) {
      j.status = "queued"; j.resumes = (j.resumes || 0) + 1; j.updatedAt = Date.now();
      for (const st of j.steps) if (st.state !== "done") st.state = "pending";
      j.logs.push(`[${new Date().toTimeString().slice(0, 8)}] resume    ↻ server restarted: job put back in the queue automatically (finished parts are kept)`);
      ids.push(j.id);
    }
    if (ids.length) save();
    return ids;
  },
  async failStaleJobs(staleMs) {
    let n = 0;
    for (const j of load().jobs) if (j.status === "running" && Date.now() - j.updatedAt > staleMs) { j.status = "error"; j.error = "Worker stopped while rendering (server restart?). Click Resume to continue."; n++; }
    if (n) save();
    return n;
  },
  async addNotification(n) { const d = load(); d.notifications.push(n); if (d.notifications.length > 5000) d.notifications.splice(0, d.notifications.length - 5000); save(); },
  async notifications(ws, limit = 50) { return load().notifications.filter((n) => n.workspaceId === ws).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit); },
  async notifiedSince(ws, key, since) { return load().notifications.some((n) => n.workspaceId === ws && n.key === key && n.createdAt > since); },
  async markNotificationsRead(ws) { for (const n of load().notifications) if (n.workspaceId === ws) n.read = true; save(); },
  async updateNotification(id, patch) { const n = load().notifications.find((x) => x.id === id); if (n) { Object.assign(n, patch); save(); } },
  async billing(ws) { return load().billing[ws]; },
  async saveBilling(ws, patch) { const d = load(); d.billing[ws] = clean(Object.assign({ plan: "free", status: "none" } as Billing, d.billing[ws], patch, { updatedAt: Date.now() })); save(); return d.billing[ws]; },
  async workspaceByStripeCustomer(cid) { return Object.entries(load().billing).find(([, b]) => b.stripeCustomerId === cid)?.[0]; },
  async countJobsSince(ws, since) { return load().jobs.filter((j) => j.workspaceId === ws && j.createdAt >= since && j.status !== "error").length; },
  async markStripeEvent(id) { const d = load(); if (d.stripeEvents.includes(id)) return false; d.stripeEvents.push(id); if (d.stripeEvents.length > 2000) d.stripeEvents.shift(); save(); return true; },
  async unmarkStripeEvent(id) { const d = load(); d.stripeEvents = d.stripeEvents.filter((x) => x !== id); save(); },
  async settings(ws) { const d = load(); return (d.settings[ws] ||= defaultSettings()); },
  async saveSettings(ws, s) { const d = load(); d.settings[ws] = clean({ ...(d.settings[ws] || defaultSettings()), ...s }); save(); return d.settings[ws]; },
};

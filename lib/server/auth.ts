import crypto from "crypto";
import fs from "fs";
import path from "path";
import type { NextRequest } from "next/server";
import { db, type Role, type User } from "./db";

export const COOKIE = "af_session";
const SESSION_DAYS = 14;
const RANK: Record<Role, number> = { Viewer: 0, Reviewer: 1, Editor: 2, Owner: 3 };

/** Secret for signing sessions/OAuth state. Set AUTH_SECRET in production; otherwise one is generated once and stored in data/. */
function secret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const f = path.join(process.cwd(), "data", ".auth_secret");
  if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, crypto.randomBytes(32).toString("hex"), { mode: 0o600 }); }
  return fs.readFileSync(f, "utf8").trim();
}
const hmac = (s: string) => crypto.createHmac("sha256", secret()).update(s).digest("base64url");

export function sign(payload: object, ttlSec: number) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString("base64url");
  return `${body}.${hmac(body)}`;
}
export function verify<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const a = Buffer.from(mac), b = Buffer.from(hmac(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const p = JSON.parse(Buffer.from(body, "base64url").toString());
  return p.exp > Date.now() / 1000 ? (p as T) : null;
}

export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt:${salt}:${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
}
export function checkPassword(pw: string, stored: string) {
  const [, salt, hash] = stored.split(":");
  const h = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(hash, "hex"));
}

/** Session carries the user's sessionVersion: bumping it (password change/reset) logs out every existing session. */
export const sessionToken = (u: User) => sign({ uid: u.id, sv: u.sessionVersion ?? 0 }, SESSION_DAYS * 86400);
// Secure cookies need https; a local install on http://localhost must not set them or some browsers drop the session.
const servedOverHttp = /^http:\/\//.test(process.env.APP_URL || "");
export const cookieOpts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES && !servedOverHttp, path: "/", maxAge: SESSION_DAYS * 86400 };

export async function currentUser(req: NextRequest) {
  await ensureSeed();
  const s = verify<{ uid: string; sv?: number }>(req.cookies.get(COOKIE)?.value);
  if (!s) return null;
  const u = await db.userById(s.uid);
  return u && (s.sv ?? 0) === (u.sessionVersion ?? 0) ? u : null;
}

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

/** Resolve the workspace for this request and require at least `min` role in it. */
export async function requireWs(req: NextRequest, min: Role = "Viewer") {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, "Not signed in");
  const ws = req.headers.get("x-workspace") || req.nextUrl.searchParams.get("ws") || (await db.memberships(u.id))[0]?.workspaceId;
  const role = ws ? await db.role(u.id, ws) : undefined;
  if (!ws || !role) throw new HttpError(403, "No access to this workspace");
  if (RANK[role] < RANK[min]) throw new HttpError(403, `Requires ${min} role (you are ${role})`);
  return { user: u, ws, role };
}

/** First run: create an owner account so the app is reachable. Change this password (SEED_EMAIL / SEED_PASSWORD)! */
const OWNER_FILE = path.join(process.cwd(), "data", ".install_owner");
function rememberInstallOwner(id: string) { fs.mkdirSync(path.dirname(OWNER_FILE), { recursive: true }); fs.writeFileSync(OWNER_FILE, id, { mode: 0o600 }); }

/**
 * Account id of the person who owns this install. Tied to an id, never to an email, which could be registered again.
 * Installs made before the id was stored: the very first account, if it still is the only candidate (it carries SEED_EMAIL).
 */
export function pickInstallOwner(users: { id: string; email: string; createdAt: number }[], seedEmail: string | undefined) {
  const first = [...users].sort((a, b) => a.createdAt - b.createdAt)[0];
  const norm = (e?: string) => (e || "").trim().toLowerCase();
  return first && norm(seedEmail) && norm(first.email) === norm(seedEmail) ? first.id : null;
}
export function installOwnerId(): string | null {
  try { return fs.readFileSync(OWNER_FILE, "utf8").trim() || null; } catch { /* not stored yet */ }
  try {
    const id = pickInstallOwner(JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "db.json"), "utf8")).users || [], process.env.SEED_EMAIL);
    if (id) rememberInstallOwner(id);
    return id;
  } catch { return null; }
}

let seeding: Promise<void> | null = null;
export function ensureSeed() {
  return (seeding ||= (async () => {
    if (await db.userCount()) return;
    const email = (process.env.SEED_EMAIL || "demo@auraflow.local").trim().toLowerCase(); // like signup, so nobody can register it again in other letters
    const u = await db.addUser({ id: "u_" + crypto.randomBytes(6).toString("hex"), email, name: "Owner", passHash: hashPassword(process.env.SEED_PASSWORD || "demo1234"), createdAt: Date.now() });
    rememberInstallOwner(u.id);
    let wss = await db.workspaces();
    if (!wss.length) { await db.addWorkspace({ id: "w_" + crypto.randomBytes(5).toString("hex"), name: "My Studio", plan: "Starter", members: 0 }); wss = await db.workspaces(); }
    for (const w of wss) await db.setMember(u.id, w.id, "Owner");
  })().catch((e) => { seeding = null; throw e; }));
}

import fs from "fs";
import path from "path";
import { Pool } from "pg";
import { defaultSettings, type Job, type Role, type Settings, type Store, type User, type Workspace, type WsChannel, type Notification, type Billing, type AuthToken } from "./db-types";

/**
 * Postgres store. Channels, jobs and settings are JSONB documents (schema-flexible),
 * users/workspaces/memberships are relational. Safe for many app servers + render workers.
 */
const SCHEMA = fs.readFileSync(path.join(process.cwd(), "lib", "server", "schema.sql"), "utf8");

const g = globalThis as unknown as { __pg?: Pool; __pgReady?: Promise<void> };
function pool() {
  if (!g.__pg) {
    g.__pg = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL_MAX || 10), ssl: process.env.PGSSL === "1" ? { rejectUnauthorized: false } : undefined });
    g.__pgReady = g.__pg.query(SCHEMA).then(() => undefined);
  }
  return g.__pg;
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const p = pool(); await g.__pgReady;
  return (await p.query(sql, params)).rows as T[];
}
const toUser = (r: Record<string, unknown>): User => ({ id: r.id as string, email: r.email as string, name: r.name as string, passHash: r.pass_hash as string, createdAt: Number(r.created_at), sessionVersion: Number(r.session_version ?? 0) });
const toWs = (r: Record<string, unknown>): Workspace => ({ id: r.id as string, name: r.name as string, plan: r.plan as string, members: Number(r.members ?? 0) });
/** JSON drops undefined values, so keys explicitly set to undefined are removed separately. */
const split = (patch: object) => ({ set: JSON.stringify(patch), unset: Object.entries(patch).filter(([, v]) => v === undefined).map(([k]) => k) });
const WS_SELECT = `SELECT w.id, w.name, w.plan, (SELECT count(*) FROM memberships m WHERE m.workspace_id = w.id) AS members FROM workspaces w`;

export const pgStore: Store = {
  kind: "postgres",
  async workspaces() { return (await q(`${WS_SELECT} ORDER BY w.created_at`)).map(toWs); },
  async workspace(id) { const [r] = await q(`${WS_SELECT} WHERE w.id = $1`, [id]); return r && toWs(r); },
  async addWorkspace(w) { await q(`INSERT INTO workspaces (id, name, plan) VALUES ($1,$2,$3)`, [w.id, w.name, w.plan]); return w; },
  async userCount() { const [r] = await q<{ n: string }>(`SELECT count(*) AS n FROM users`); return Number(r.n); },
  async userById(id) { const [r] = await q(`SELECT * FROM users WHERE id = $1`, [id]); return r && toUser(r); },
  async userByEmail(email) { const [r] = await q(`SELECT * FROM users WHERE email = $1`, [email.toLowerCase().trim()]); return r && toUser(r); },
  async addUser(u) { await q(`INSERT INTO users (id, email, name, pass_hash, created_at) VALUES ($1,$2,$3,$4,$5)`, [u.id, u.email, u.name, u.passHash, u.createdAt]); return u; },
  async updateUser(id, patch) {
    const sets: string[] = [], vals: unknown[] = [id];
    if (patch.name !== undefined) { vals.push(patch.name); sets.push(`name = $${vals.length}`); }
    if (patch.passHash !== undefined) { vals.push(patch.passHash); sets.push(`pass_hash = $${vals.length}`); }
    if (patch.sessionVersion !== undefined) { vals.push(patch.sessionVersion); sets.push(`session_version = $${vals.length}`); }
    if (sets.length) await q(`UPDATE users SET ${sets.join(", ")} WHERE id = $1`, vals);
  },
  async addToken(t) {
    await q(`INSERT INTO auth_tokens (id, kind, token_hash, email, workspace_id, created_at, expires_at, data) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [t.id, t.kind, t.tokenHash, t.email, t.workspaceId ?? null, t.createdAt, t.expiresAt, JSON.stringify(t)]);
  },
  async tokenByHash(h) { const [r] = await q<{ data: AuthToken }>(`SELECT data FROM auth_tokens WHERE token_hash = $1`, [h]); return r?.data; },
  async consumeToken(h) {
    const now = Date.now();
    const [r] = await q<{ data: AuthToken }>(`UPDATE auth_tokens SET used_at = $2, data = data || jsonb_build_object('usedAt', $2::bigint)
      WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > $2 RETURNING data`, [h, now]);
    return r?.data;
  },
  async pendingInvites(ws) {
    return (await q<{ data: AuthToken }>(`SELECT data FROM auth_tokens WHERE kind = 'invite' AND workspace_id = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > $2 ORDER BY created_at DESC`, [ws, Date.now()])).map((r) => r.data);
  },
  async revokeToken(id) { await q(`UPDATE auth_tokens SET revoked_at = $2, data = data || jsonb_build_object('revokedAt', $2::bigint) WHERE id = $1 AND used_at IS NULL`, [id, Date.now()]); },
  async revokeTokensFor(kind, email, ws) {
    await q(`UPDATE auth_tokens SET revoked_at = $4, data = data || jsonb_build_object('revokedAt', $4::bigint)
      WHERE kind = $1 AND email = $2 AND ($3::text IS NULL OR workspace_id = $3) AND used_at IS NULL AND revoked_at IS NULL`, [kind, email, ws ?? null, Date.now()]);
  },
  async countTokensSince(kind, email, since) { const [r] = await q<{ n: string }>(`SELECT count(*) AS n FROM auth_tokens WHERE kind = $1 AND email = $2 AND created_at > $3`, [kind, email, since]); return Number(r.n); },
  async memberships(userId) {
    return (await q(`SELECT m.* FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 ORDER BY w.created_at`, [userId]))
      .map((r) => ({ userId: r.user_id as string, workspaceId: r.workspace_id as string, role: r.role as Role }));
  },
  async members(ws) {
    return (await q(`SELECT m.role, m.workspace_id, u.* FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 ORDER BY u.created_at`, [ws]))
      .map((r) => ({ userId: r.id as string, workspaceId: ws, role: r.role as Role, user: toUser(r) }));
  },
  async role(userId, ws) { const [r] = await q<{ role: Role }>(`SELECT role FROM memberships WHERE user_id = $1 AND workspace_id = $2`, [userId, ws]); return r?.role; },
  async setMember(userId, ws, role) {
    if (!role) await q(`DELETE FROM memberships WHERE user_id = $1 AND workspace_id = $2`, [userId, ws]);
    else await q(`INSERT INTO memberships (user_id, workspace_id, role) VALUES ($1,$2,$3) ON CONFLICT (user_id, workspace_id) DO UPDATE SET role = EXCLUDED.role`, [userId, ws, role]);
  },
  async channels(ws) { return (await q<{ data: WsChannel }>(`SELECT data FROM channels WHERE workspace_id = $1 ORDER BY data->>'name'`, [ws])).map((r) => r.data); },
  async channel(id) { const [r] = await q<{ data: WsChannel }>(`SELECT data FROM channels WHERE id = $1`, [id]); return r?.data; },
  async addChannel(c) { await q(`INSERT INTO channels (id, workspace_id, data) VALUES ($1,$2,$3)`, [c.id, c.workspaceId, JSON.stringify(c)]); return c; },
  async updateChannel(id, patch) {
    const { id: _i, workspaceId: _w, ...rest } = patch as Partial<WsChannel>;
    const { set, unset } = split(rest);
    const [r] = await q<{ data: WsChannel }>(`UPDATE channels SET data = (data || $2::jsonb) - $3::text[] WHERE id = $1 RETURNING data`, [id, set, unset]);
    return r?.data;
  },
  async deleteWorkspace(id) { await q(`DELETE FROM workspaces WHERE id = $1`, [id]); }, // FK cascades remove everything inside
  async deleteUser(id) {
    const [u] = await q<{ email: string }>(`SELECT email FROM users WHERE id = $1`, [id]);
    if (u) await q(`DELETE FROM auth_tokens WHERE kind = 'reset' AND email = $1`, [u.email]);
    await q(`DELETE FROM users WHERE id = $1`, [id]); // memberships cascade
  },
  async deleteJob(id) { await q(`DELETE FROM jobs WHERE id = $1`, [id]); },
  async deleteChannel(id) { await q(`DELETE FROM channels WHERE id = $1`, [id]); },
  async jobs(ws, limit = 200) { return (await q<{ data: Job }>(`SELECT data FROM jobs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT $2`, [ws, limit])).map((r) => r.data); },
  async job(id) { const [r] = await q<{ data: Job }>(`SELECT data FROM jobs WHERE id = $1`, [id]); return r?.data; },
  async addJob(j) {
    await q(`INSERT INTO jobs (id, workspace_id, channel_id, status, created_at, updated_at, data) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [j.id, j.workspaceId, j.channelId, j.status, j.createdAt, j.updatedAt, JSON.stringify(j)]);
    return j;
  },
  async saveJob(j) {
    j.updatedAt = Date.now();
    await q(`UPDATE jobs SET status = $2, updated_at = $3, data = $4 WHERE id = $1`, [j.id, j.status, j.updatedAt, JSON.stringify(j)]);
  },
  async claimJob(worker, opts = {}) {
    const now = Date.now();
    const [r] = await q<{ data: Job }>(`
      UPDATE jobs SET status = 'running', updated_at = $2,
        data = data || jsonb_build_object('status', 'running', 'worker', $1::text, 'updatedAt', $2::bigint)
      WHERE id = (SELECT id FROM jobs WHERE status = 'queued' AND NOT (workspace_id = ANY($3::text[]))
                  ORDER BY (workspace_id = ANY($4::text[])) DESC, created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING data`, [worker, now, opts.excludeWorkspaces || [], opts.priorityWorkspaces || []]);
    return r?.data ?? null;
  },
  async runningCounts() {
    const rows = await q<{ workspace_id: string; n: string }>(`SELECT workspace_id, count(*) AS n FROM jobs WHERE status = 'running' GROUP BY workspace_id`);
    return Object.fromEntries(rows.map((r) => [r.workspace_id, Number(r.n)]));
  },
  async queuedWorkspaces() { return (await q<{ workspace_id: string }>(`SELECT DISTINCT workspace_id FROM jobs WHERE status = 'queued'`)).map((r) => r.workspace_id); },
  async requeueOrphans(host, workerId) {
    const rows = await q<{ id: string }>(`
      UPDATE jobs SET status = 'queued', data = data || jsonb_build_object('status', 'queued', 'resumes', COALESCE((data->>'resumes')::int, 0) + 1)
      WHERE status = 'running' AND data->>'worker' LIKE $1 AND data->>'worker' <> $2 RETURNING id`, [host + ":%", workerId]);
    return rows.map((r) => r.id);
  },
  async failStaleJobs(staleMs) {
    const rows = await q(`
      UPDATE jobs SET status = 'error', data = data || jsonb_build_object('status', 'error', 'error', 'Worker stopped while rendering (server restart?). Click Resume to continue.')
      WHERE status = 'running' AND updated_at < $1 RETURNING id`, [Date.now() - staleMs]);
    return rows.length;
  },
  async addNotification(n) {
    await q(`INSERT INTO notifications (id, workspace_id, key, created_at, read, data) VALUES ($1,$2,$3,$4,$5,$6)`, [n.id, n.workspaceId, n.key, n.createdAt, n.read, JSON.stringify(n)]);
  },
  async notifications(ws, limit = 50) {
    return (await q<{ data: Notification; read: boolean }>(`SELECT data, read FROM notifications WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT $2`, [ws, limit])).map((r) => ({ ...r.data, read: r.read }));
  },
  async notifiedSince(ws, key, since) {
    return (await q(`SELECT 1 FROM notifications WHERE workspace_id = $1 AND key = $2 AND created_at > $3 LIMIT 1`, [ws, key, since])).length > 0;
  },
  async markNotificationsRead(ws) { await q(`UPDATE notifications SET read = true WHERE workspace_id = $1 AND NOT read`, [ws]); },
  async updateNotification(id, patch) { await q(`UPDATE notifications SET data = data || $2::jsonb WHERE id = $1`, [id, JSON.stringify(patch)]); },
  async billing(ws) { const [r] = await q<{ data: Billing }>(`SELECT data FROM billing WHERE workspace_id = $1`, [ws]); return r?.data; },
  async saveBilling(ws, patch) {
    const { set, unset } = split({ ...patch, updatedAt: Date.now() });
    const [r] = await q<{ data: Billing }>(`
      INSERT INTO billing (workspace_id, stripe_customer_id, data) VALUES ($1, $4, ('{"plan":"free","status":"none"}'::jsonb || $2::jsonb) - $3::text[])
      ON CONFLICT (workspace_id) DO UPDATE SET data = (billing.data || $2::jsonb) - $3::text[], stripe_customer_id = COALESCE($4, billing.stripe_customer_id)
      RETURNING data`, [ws, set, unset, patch.stripeCustomerId ?? null]);
    return r.data;
  },
  async workspaceByStripeCustomer(cid) { const [r] = await q<{ workspace_id: string }>(`SELECT workspace_id FROM billing WHERE stripe_customer_id = $1`, [cid]); return r?.workspace_id; },
  async countJobsSince(ws, since) { const [r] = await q<{ n: string }>(`SELECT count(*) AS n FROM jobs WHERE workspace_id = $1 AND created_at >= $2 AND status <> 'error'`, [ws, since]); return Number(r.n); },
  async markStripeEvent(id) { return (await q(`INSERT INTO stripe_events (id, at) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id`, [id, Date.now()])).length > 0; },
  async unmarkStripeEvent(id) { await q(`DELETE FROM stripe_events WHERE id = $1`, [id]); },
  async settings(ws) {
    const [r] = await q<{ data: Settings }>(`SELECT data FROM settings WHERE workspace_id = $1`, [ws]);
    return { ...defaultSettings(), ...(r?.data ?? {}) };
  },
  async saveSettings(ws, s) {
    const { set, unset } = split(s);
    const [r] = await q<{ data: Settings }>(`
      INSERT INTO settings (workspace_id, data) VALUES ($1, $2::jsonb - $4::text[])
      ON CONFLICT (workspace_id) DO UPDATE SET data = (settings.data || $3::jsonb) - $4::text[]
      RETURNING data`, [ws, JSON.stringify({ ...defaultSettings(), ...JSON.parse(set) }), set, unset]);
    return { ...defaultSettings(), ...r.data };
  },
  async close() { await g.__pg?.end(); g.__pg = undefined; },
};

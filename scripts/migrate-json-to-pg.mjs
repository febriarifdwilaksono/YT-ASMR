// Copies data/db.json (dev store) into Postgres. Safe to re-run: existing rows are updated, nothing is deleted.
// Usage: DATABASE_URL=postgres://user:pass@host/db node scripts/migrate-json-to-pg.mjs [path/to/db.json]
import fs from "fs";
import path from "path";
import pg from "pg";

const file = process.argv[2] || path.join(process.cwd(), "data", "db.json");
if (!process.env.DATABASE_URL) { console.error("Set DATABASE_URL first."); process.exit(1); }
if (!fs.existsSync(file)) { console.error("Not found:", file); process.exit(1); }
const d = JSON.parse(fs.readFileSync(file, "utf8"));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === "1" ? { rejectUnauthorized: false } : undefined });
await client.connect();
await client.query(fs.readFileSync(path.join(process.cwd(), "lib", "server", "schema.sql"), "utf8"));
await client.query("BEGIN");
try {
  for (const w of d.workspaces || []) await client.query("INSERT INTO workspaces (id, name, plan) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, plan = EXCLUDED.plan", [w.id, w.name, w.plan || "Starter"]);
  for (const u of d.users || []) await client.query("INSERT INTO users (id, email, name, pass_hash, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name, pass_hash = EXCLUDED.pass_hash", [u.id, u.email, u.name, u.passHash, u.createdAt]);
  for (const m of d.memberships || []) await client.query("INSERT INTO memberships (user_id, workspace_id, role) VALUES ($1,$2,$3) ON CONFLICT (user_id, workspace_id) DO UPDATE SET role = EXCLUDED.role", [m.userId, m.workspaceId, m.role]);
  for (const c of d.channels || []) await client.query("INSERT INTO channels (id, workspace_id, data) VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data", [c.id, c.workspaceId, JSON.stringify(c)]);
  for (const j of d.jobs || []) {
    if (j.status === "running" || j.status === "queued") { j.status = "error"; j.error = "Interrupted by migration. Launch again."; }
    await client.query("INSERT INTO jobs (id, workspace_id, channel_id, status, created_at, updated_at, data) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, data = EXCLUDED.data", [j.id, j.workspaceId, j.channelId, j.status, j.createdAt, j.updatedAt || j.createdAt, JSON.stringify(j)]);
  }
  for (const [ws, s] of Object.entries(d.settings || {})) await client.query("INSERT INTO settings (workspace_id, data) VALUES ($1,$2) ON CONFLICT (workspace_id) DO UPDATE SET data = EXCLUDED.data", [ws, JSON.stringify(s)]);
  await client.query("COMMIT");
  console.log(`Migrated: ${d.workspaces?.length || 0} workspaces, ${d.users?.length || 0} users, ${d.memberships?.length || 0} memberships, ${d.channels?.length || 0} channels, ${d.jobs?.length || 0} jobs, ${Object.keys(d.settings || {}).length} settings`);
} catch (e) { await client.query("ROLLBACK"); console.error("Migration failed, nothing written:", e.message); process.exitCode = 1; }
await client.end();

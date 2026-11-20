-- AuraFlow Postgres schema (idempotent). Applied automatically on startup.
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL, pass_hash text NOT NULL, created_at bigint NOT NULL);
CREATE TABLE IF NOT EXISTS workspaces (
  id text PRIMARY KEY, name text NOT NULL, plan text NOT NULL DEFAULT 'Starter', created_at bigint NOT NULL DEFAULT (extract(epoch from now())*1000)::bigint);
CREATE TABLE IF NOT EXISTS memberships (
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('Owner','Editor','Reviewer','Viewer')),
  PRIMARY KEY (user_id, workspace_id));
CREATE INDEX IF NOT EXISTS memberships_ws ON memberships(workspace_id);
CREATE TABLE IF NOT EXISTS channels (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, data jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS channels_ws ON channels(workspace_id);
CREATE TABLE IF NOT EXISTS jobs (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, channel_id text NOT NULL,
  status text NOT NULL, created_at bigint NOT NULL, updated_at bigint NOT NULL, data jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS jobs_ws_created ON jobs(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(created_at) WHERE status = 'queued';
CREATE TABLE IF NOT EXISTS settings (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key text NOT NULL, created_at bigint NOT NULL, read boolean NOT NULL DEFAULT false, data jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS notifications_ws_created ON notifications(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_dedupe ON notifications(workspace_id, key, created_at);
CREATE TABLE IF NOT EXISTS billing (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  stripe_customer_id text UNIQUE, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS stripe_events (id text PRIMARY KEY, at bigint NOT NULL);
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS auth_tokens (
  id text PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('invite','reset')), token_hash text NOT NULL UNIQUE,
  email text NOT NULL, workspace_id text REFERENCES workspaces(id) ON DELETE CASCADE,
  created_at bigint NOT NULL, expires_at bigint NOT NULL, used_at bigint, revoked_at bigint, data jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS auth_tokens_ws ON auth_tokens(workspace_id) WHERE kind = 'invite';
CREATE INDEX IF NOT EXISTS auth_tokens_email ON auth_tokens(kind, email, created_at);

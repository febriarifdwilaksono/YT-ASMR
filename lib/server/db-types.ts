import type { Channel } from "@/lib/data";

export type StepState = "pending" | "running" | "done" | "error";
export interface Job {
  id: string; workspaceId: string; channelId: string; niche: string; prompt: string;
  options: { durationMin: number; scenes: number; resolution: "4k" | "1080p"; shorts: boolean; publish: "schedule" | "draft" };
  status: "queued" | "running" | "done" | "error";
  steps: { name: string; state: StepState; progress: number }[];
  logs: string[]; blueprint?: unknown; output?: { video?: string; thumbnail?: string; shorts?: string[]; youtubeId?: string; storage?: "local" | "s3"; keys?: Record<string, string>; bytes?: number };
  error?: string; cost: number; createdAt: number; updatedAt: number; worker?: string;
}
export interface Settings {
  geminiKey?: string; openaiKey?: string; falKey?: string; elevenKey?: string; webhookUrl?: string;
  llmModel: string; imageModel: string; videoModel: string;
  youtube: Record<string, { refreshToken?: string; clientId?: string; clientSecret?: string; title?: string; ytChannelId?: string; avatar?: string }>;
  googleClientId?: string; googleClientSecret?: string;
  dismissedInsights?: string[];
  kieKey?: string;
  anthropicKey?: string;
  metaKey?: string;
  /** Which text provider is tried first (the others are fallbacks). */
  textPrimary?: "claude" | "meta";
  claudeTasks?: Partial<Record<"director" | "brief" | "titles", { model: "claude-haiku-5-5" | "claude-sonnet-5-5" | "claude-opus-5-5"; effort: "low" | "medium" | "high" }>>;
  kieModels?: import("@/lib/kie-catalog").KieSelection;
  kiePrices?: Record<string, number>; // per-workspace price overrides in kie credits
  notify?: NotifySettings;
  previewMode: boolean;
}
export type NotifyKind = "job.done" | "job.error" | "insight.critical" | "ypp.ready" | "sync.failed" | "billing.issue";
export interface NotifySettings {
  telegramToken?: string; telegramChatId?: string;
  emails?: string[];
  events?: Partial<Record<NotifyKind, { telegram?: boolean; email?: boolean }>>;
}
export interface Notification {
  id: string; workspaceId: string; kind: NotifyKind; key: string; title: string; body: string;
  link?: string; severity: "critical" | "warning" | "success" | "info"; createdAt: number; read: boolean;
  delivered?: { telegram?: string; email?: string; webhook?: string }; // "ok" or error text
}
export interface Billing {
  plan: import("@/lib/plans").PlanId;
  status: "none" | "active" | "trialing" | "past_due" | "canceled";
  stripeCustomerId?: string; subscriptionId?: string;
  currentPeriodStart?: number; currentPeriodEnd?: number; cancelAtPeriodEnd?: boolean;
  pastDueSince?: number; updatedAt: number;
}
export type Role = "Owner" | "Editor" | "Reviewer" | "Viewer";
export interface User { id: string; email: string; name: string; passHash: string; createdAt: number; sessionVersion?: number }
/** One-time tokens (invites, password resets). Only the SHA-256 of the token is stored. */
export interface AuthToken {
  id: string; kind: "invite" | "reset"; tokenHash: string; email: string;
  userId?: string; workspaceId?: string; role?: Role; createdBy?: string;
  createdAt: number; expiresAt: number; usedAt?: number; revokedAt?: number;
}
export interface Workspace { id: string; name: string; plan: string; members: number }
export type WsChannel = Channel & { workspaceId: string };

export const defaultSettings = (): Settings => ({
  llmModel: "gemini-2.5-pro", imageModel: "fal-ai/flux-pro/v1.1-ultra", videoModel: "fal-ai/kling-video/v2.1/master/image-to-video",
  youtube: {}, previewMode: true,
});

/** Every storage backend implements this. All methods are async so Postgres and the JSON file are interchangeable. */
export interface Store {
  kind: "json" | "postgres";
  workspaces(): Promise<Workspace[]>;
  workspace(id: string): Promise<Workspace | undefined>;
  addWorkspace(w: Workspace): Promise<Workspace>;
  userCount(): Promise<number>;
  userById(id: string): Promise<User | undefined>;
  userByEmail(email: string): Promise<User | undefined>;
  addUser(u: User): Promise<User>;
  updateUser(id: string, patch: Partial<Pick<User, "name" | "passHash" | "sessionVersion">>): Promise<void>;
  addToken(t: AuthToken): Promise<void>;
  tokenByHash(hash: string): Promise<AuthToken | undefined>;
  /** Atomically consume a token; returns it only if it was unused, unrevoked and unexpired. */
  consumeToken(hash: string): Promise<AuthToken | undefined>;
  pendingInvites(ws: string): Promise<AuthToken[]>;
  revokeToken(id: string): Promise<void>;
  /** Revoke every open token of a kind for an email (e.g. old reset links after a new one / after reset). */
  revokeTokensFor(kind: AuthToken["kind"], email: string, workspaceId?: string): Promise<void>;
  countTokensSince(kind: AuthToken["kind"], email: string, since: number): Promise<number>;
  memberships(userId: string): Promise<{ userId: string; workspaceId: string; role: Role }[]>;
  members(ws: string): Promise<{ userId: string; workspaceId: string; role: Role; user: User }[]>;
  role(userId: string, ws: string): Promise<Role | undefined>;
  setMember(userId: string, ws: string, role: Role | null): Promise<void>;
  channels(ws: string): Promise<WsChannel[]>;
  channel(id: string): Promise<WsChannel | undefined>;
  addChannel(c: WsChannel): Promise<WsChannel>;
  /** Atomic shallow merge; keys set to undefined are removed. */
  updateChannel(id: string, patch: Partial<Channel>): Promise<WsChannel | undefined>;
  deleteChannel(id: string): Promise<void>;
  /** Removes the workspace and everything in it (channels, jobs, settings, notifications, billing, invites). */
  deleteWorkspace(id: string): Promise<void>;
  /** Removes the user, their memberships and their one-time tokens. */
  deleteUser(id: string): Promise<void>;
  jobs(ws: string, limit?: number): Promise<Job[]>;
  job(id: string): Promise<Job | undefined>;
  addJob(j: Job): Promise<Job>;
  /** Persist the whole job document (called often while a job runs). */
  saveJob(j: Job): Promise<void>;
  /** Atomically take the oldest queued job for this worker, or null. Safe across many servers. */
  claimJob(worker: string, opts?: { excludeWorkspaces?: string[]; priorityWorkspaces?: string[] }): Promise<Job | null>;
  /** Running job count per workspace (for per-plan parallelism limits). */
  runningCounts(): Promise<Record<string, number>>;
  /** Workspaces that currently have queued jobs. */
  queuedWorkspaces(): Promise<string[]>;
  /** Jobs left "running" by a crashed worker (no update for `staleMs`) are marked failed. */
  failStaleJobs(staleMs: number): Promise<number>;
  addNotification(n: Notification): Promise<void>;
  notifications(ws: string, limit?: number): Promise<Notification[]>;
  /** True if a notification with this dedupe key was created after `since` (ms epoch). */
  notifiedSince(ws: string, key: string, since: number): Promise<boolean>;
  markNotificationsRead(ws: string): Promise<void>;
  updateNotification(id: string, patch: Partial<Notification>): Promise<void>;
  billing(ws: string): Promise<Billing | undefined>;
  saveBilling(ws: string, patch: Partial<Billing>): Promise<Billing>;
  workspaceByStripeCustomer(customerId: string): Promise<string | undefined>;
  /** Jobs created since `since` that count toward quota (everything except failed jobs). */
  countJobsSince(ws: string, since: number): Promise<number>;
  /** Returns true the first time an event id is seen (webhook idempotency). */
  markStripeEvent(id: string): Promise<boolean>;
  /** Undo the mark when processing failed, so Stripe's retry is processed. */
  unmarkStripeEvent(id: string): Promise<void>;
  settings(ws: string): Promise<Settings>;
  /** Atomic shallow merge of top-level settings keys. */
  saveSettings(ws: string, s: Partial<Settings>): Promise<Settings>;
  close?(): Promise<void>;
}

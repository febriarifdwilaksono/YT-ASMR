import { db, type User } from "./db";
import { deleteJobFiles } from "./storage";

/**
 * Self-service account deletion & data export (Privacy Policy §5, §7).
 * Deleting an account:
 *  - leaves shared workspaces (memberships removed),
 *  - deletes workspaces where the user is the only member, with all channels, jobs, settings and rendered files,
 *  - refuses while it would strand a team (sole Owner of a workspace with other members),
 *    while a paid subscription is still active, or while renders are running in a workspace to be deleted.
 */
export interface DeletionPlan {
  deleteWorkspaces: { id: string; name: string; channels: number; jobs: number }[];
  leaveWorkspaces: { id: string; name: string; role: string }[];
  blockers: string[];
}

export async function planDeletion(user: User): Promise<DeletionPlan> {
  const plan: DeletionPlan = { deleteWorkspaces: [], leaveWorkspaces: [], blockers: [] };
  for (const m of await db.memberships(user.id)) {
    const [ws, members] = await Promise.all([db.workspace(m.workspaceId), db.members(m.workspaceId)]);
    if (!ws) continue;
    const others = members.filter((x) => x.userId !== user.id);
    if (others.length) {
      if (m.role === "Owner" && !others.some((x) => x.role === "Owner"))
        plan.blockers.push(`You are the only Owner of "${ws.name}", which has ${others.length} other member(s). Make someone else Owner in Settings → Team first.`);
      plan.leaveWorkspaces.push({ id: ws.id, name: ws.name, role: m.role });
      continue;
    }
    const [channels, jobs, billing] = await Promise.all([db.channels(ws.id), db.jobs(ws.id, 10000), db.billing(ws.id)]);
    if (billing?.subscriptionId && ["active", "trialing", "past_due"].includes(billing.status))
      plan.blockers.push(`"${ws.name}" has an active ${billing.plan} subscription. Cancel it in Settings → Billing & Usage → Manage billing first, so you are not charged again.`);
    const busy = jobs.filter((j) => j.status === "running" || j.status === "queued").length;
    if (busy) plan.blockers.push(`"${ws.name}" has ${busy} render(s) running or queued. Wait for them to finish.`);
    plan.deleteWorkspaces.push({ id: ws.id, name: ws.name, channels: channels.length, jobs: jobs.length });
  }
  return plan;
}

export async function deleteAccount(user: User, log: (m: string) => void = console.log) {
  const plan = await planDeletion(user);
  if (plan.blockers.length) return { ok: false as const, plan };
  let filesFailed = 0;
  for (const w of plan.deleteWorkspaces) {
    // rendered videos/thumbnails/Shorts first (bucket or local disk), then the database rows
    for (const j of await db.jobs(w.id, 10000)) {
      try { await deleteJobFiles(w.id, j.id); } catch (e) { filesFailed++; log(`[account] could not delete files of ${j.id}: ${(e as Error).message}`); }
    }
    await db.deleteWorkspace(w.id);
  }
  await db.deleteUser(user.id); // also removes memberships of shared workspaces
  log(`[account] deleted user ${user.id}: ${plan.deleteWorkspaces.length} workspace(s) removed, ${plan.leaveWorkspaces.length} left${filesFailed ? `, ${filesFailed} file deletion(s) failed` : ""}`);
  return { ok: true as const, plan, filesFailed };
}

/** Everything AuraFlow holds about the user, as JSON. Secrets are never exported, only whether they are set. */
export async function exportData(user: User) {
  const memberships = await db.memberships(user.id);
  const workspaces = [];
  for (const m of memberships) {
    const ws = await db.workspace(m.workspaceId);
    if (!ws) continue;
    const entry: Record<string, unknown> = { id: ws.id, name: ws.name, role: m.role };
    if (m.role === "Owner") {
      const [channels, jobs, settings, notifications, billing] = await Promise.all([
        db.channels(ws.id), db.jobs(ws.id, 10000), db.settings(ws.id), db.notifications(ws.id, 1000), db.billing(ws.id),
      ]);
      entry.channels = channels;
      entry.jobs = jobs.map(({ logs: _l, ...j }) => j);
      entry.notifications = notifications.map(({ delivered: _d, ...n }) => n);
      entry.billing = billing ? { plan: billing.plan, status: billing.status, currentPeriodEnd: billing.currentPeriodEnd } : null;
      entry.settings = {
        previewMode: settings.previewMode, llmModel: settings.llmModel, kieModels: settings.kieModels, claudeTasks: settings.claudeTasks,
        configuredKeys: (["anthropicKey", "metaKey", "kieKey", "geminiKey", "openaiKey", "falKey", "elevenKey", "googleClientSecret"] as const).filter((k) => !!settings[k]),
        connectedYouTubeChannels: Object.entries(settings.youtube || {}).filter(([, y]) => y.refreshToken).map(([id, y]) => ({ channelId: id, title: y.title })),
        notifyEmails: settings.notify?.emails ?? [],
      };
    }
    workspaces.push(entry);
  }
  return {
    exportedAt: new Date().toISOString(),
    note: "API keys, OAuth tokens and password hashes are never included. Rendered video files are available in the app or from your storage bucket.",
    user: { id: user.id, email: user.email, name: user.name, createdAt: new Date(user.createdAt).toISOString() },
    workspaces,
  };
}

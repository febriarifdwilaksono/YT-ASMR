import { db, type NotifySettings, type NotifyKind } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { KINDS, eventPrefs, emailConfigured } from "@/lib/server/notify";
export const dynamic = "force-dynamic";
const view = (n: NotifySettings = {}) => ({
  telegramToken: n.telegramToken ? "••••" + n.telegramToken.slice(-4) : "", telegramChatId: n.telegramChatId || "",
  emails: n.emails || [], emailServer: emailConfigured(),
  events: KINDS.map((k) => ({ kind: k.kind, label: k.label, ...eventPrefs(n, k.kind) })),
});
export const GET = handle(async (req) => json(view((await db.settings(await wsOf(req, "Owner"))).notify)));
export const PUT = handle(async (req) => {
  const ws = await wsOf(req, "Owner"); const b = await req.json();
  const cur: NotifySettings = (await db.settings(ws)).notify || {};
  const next: NotifySettings = { ...cur };
  if (typeof b.telegramToken === "string" && !b.telegramToken.startsWith("••••")) next.telegramToken = b.telegramToken.trim() || undefined;
  if (typeof b.telegramChatId === "string") next.telegramChatId = b.telegramChatId.trim() || undefined;
  if (Array.isArray(b.emails)) {
    const emails = b.emails.map((e: string) => String(e).trim().toLowerCase()).filter(Boolean);
    const bad = emails.find((e: string) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (bad) return json({ error: `Invalid email: ${bad}` }, 400);
    next.emails = Array.from(new Set(emails)).slice(0, 10) as string[];
  }
  if (b.events && typeof b.events === "object") {
    next.events = { ...(cur.events || {}) };
    for (const k of KINDS) if (b.events[k.kind]) next.events[k.kind as NotifyKind] = { telegram: !!b.events[k.kind].telegram, email: !!b.events[k.kind].email };
  }
  await db.saveSettings(ws, { notify: next });
  return json(view(next));
});

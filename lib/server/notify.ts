import crypto from "crypto";
import nodemailer from "nodemailer";
import { db, type NotifyKind, type Notification, type NotifySettings } from "./db";

/**
 * One entry point for every alert. Always stored in-app; optionally sent to Telegram, email and the webhook.
 * `dedupeHours` stops the same alert (same key) from being sent again inside that window.
 */
export const KINDS: { kind: NotifyKind; label: string; defaults: { telegram: boolean; email: boolean } }[] = [
  { kind: "job.done", label: "Video finished", defaults: { telegram: true, email: false } },
  { kind: "job.error", label: "Render failed", defaults: { telegram: true, email: true } },
  { kind: "insight.critical", label: "Critical insight", defaults: { telegram: true, email: true } },
  { kind: "ypp.ready", label: "Channel eligible for YPP", defaults: { telegram: true, email: true } },
  { kind: "sync.failed", label: "YouTube sync failing", defaults: { telegram: false, email: true } },
  { kind: "billing.issue", label: "Billing & plan changes", defaults: { telegram: true, email: true } },
  { kind: "autopilot.paused", label: "Autopilot paused (low kie.ai credit)", defaults: { telegram: true, email: true } },
];
const TG = () => process.env.TELEGRAM_API_BASE || "https://api.telegram.org";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const ICON: Record<Notification["severity"], string> = { critical: "🔴", warning: "🟠", success: "✅", info: "🔵" };

export function eventPrefs(n: NotifySettings | undefined, kind: NotifyKind) {
  const d = KINDS.find((k) => k.kind === kind)!.defaults;
  return { ...d, ...(n?.events?.[kind] ?? {}) };
}

export async function sendTelegram(token: string, chatId: string, html: string) {
  const r = await fetch(`${TG()}/bot${token}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(`Telegram ${r.status}: ${d.description || "send failed"}`);
}

/** Finds the chat id of whoever last messaged the bot (user sends /start to the bot, then clicks "Detect"). */
export async function detectTelegramChat(token: string) {
  const r = await fetch(`${TG()}/bot${token}/getUpdates?limit=20`);
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 404) throw new Error("Token is not valid. Copy the whole token from BotFather (it looks like 123456789:AA…).");
  if (!r.ok || !d.ok) throw new Error(d.description || `Telegram ${r.status}`);
  const msgs = (d.result || []).map((u: { message?: { chat: { id: number; title?: string; first_name?: string; username?: string } } ; my_chat_member?: { chat: { id: number; title?: string } } }) => u.message?.chat || u.my_chat_member?.chat).filter(Boolean);
  const last = msgs[msgs.length - 1];
  if (!last) throw new Error("No messages yet. Open your bot in Telegram, press Start (or add it to a group), then try again.");
  return { chatId: String(last.id), name: last.title || last.first_name || last.username || String(last.id) };
}

let mailer: nodemailer.Transporter | null = null;
export const emailConfigured = () => !!process.env.SMTP_URL;
export async function sendEmail(to: string[], subject: string, text: string, html: string) {
  if (!process.env.SMTP_URL) throw new Error("SMTP_URL is not set on the server");
  mailer ||= nodemailer.createTransport(process.env.SMTP_URL);
  await mailer.sendMail({ from: process.env.EMAIL_FROM || "AuraFlow <no-reply@localhost>", to, subject, text, html });
}

export async function notify(ws: string, e: { kind: NotifyKind; key: string; title: string; body: string; link?: string; severity: Notification["severity"]; dedupeHours?: number }) {
  try {
    if (e.dedupeHours && (await db.notifiedSince(ws, e.key, Date.now() - e.dedupeHours * 3600e3))) return null;
    const n: Notification = { id: "ntf_" + crypto.randomBytes(6).toString("hex"), workspaceId: ws, kind: e.kind, key: e.key, title: e.title, body: e.body, link: e.link, severity: e.severity, createdAt: Date.now(), read: false, delivered: {} };
    await db.addNotification(n);

    const s = await db.settings(ws);
    const prefs = eventPrefs(s.notify, e.kind);
    const ws_ = await db.workspace(ws);
    const url = e.link && process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, "")}${e.link}` : undefined;
    const tasks: Promise<void>[] = [];
    const delivered: NonNullable<Notification["delivered"]> = {};

    if (prefs.telegram && s.notify?.telegramToken && s.notify?.telegramChatId) {
      const html = `${ICON[e.severity]} <b>${esc(e.title)}</b>\n${esc(e.body)}${url ? `\n<a href="${esc(url)}">Open in AuraFlow</a>` : ""}\n<i>${esc(ws_?.name || "")}</i>`;
      tasks.push(sendTelegram(s.notify.telegramToken, s.notify.telegramChatId, html).then(() => { delivered.telegram = "ok"; }, (err) => { delivered.telegram = err.message; }));
    }
    if (prefs.email && s.notify?.emails?.length && emailConfigured()) {
      const html = `<div style="font-family:system-ui,sans-serif;max-width:560px"><p style="font-size:16px"><b>${ICON[e.severity]} ${esc(e.title)}</b></p><p style="color:#444;line-height:1.5">${esc(e.body).replace(/\n/g, "<br>")}</p>${url ? `<p><a href="${esc(url)}" style="background:#6366f1;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none">Open in AuraFlow</a></p>` : ""}<p style="color:#999;font-size:12px">${esc(ws_?.name || "")} · AuraFlow Studio</p></div>`;
      tasks.push(sendEmail(s.notify.emails, `[AuraFlow] ${e.title}`, `${e.title}\n\n${e.body}${url ? `\n\n${url}` : ""}`, html).then(() => { delivered.email = "ok"; }, (err) => { delivered.email = err.message; }));
    }
    if (s.webhookUrl) {
      tasks.push(fetch(s.webhookUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: e.kind, notification: { ...n, delivered: undefined } }) })
        .then((r) => { delivered.webhook = r.ok ? "ok" : `HTTP ${r.status}`; }, (err) => { delivered.webhook = err.message; }));
    }
    await Promise.all(tasks);
    if (Object.keys(delivered).length) await db.updateNotification(n.id, { delivered });
    return { ...n, delivered };
  } catch (err) {
    console.error("[notify] failed:", (err as Error).message); // never let alerts break the caller
    return null;
  }
}

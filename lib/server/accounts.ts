import crypto from "crypto";
import { db, type AuthToken, type Role, type User } from "./db";
import { sendEmail, emailConfigured } from "./notify";
import { HttpError } from "./auth";

/** Raw tokens only ever exist in the emailed link; the database stores their SHA-256. */
export const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
const newToken = () => crypto.randomBytes(32).toString("base64url");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const INVITE_DAYS = 7, RESET_MIN = 60;

function emailHtml(title: string, lines: string[], cta: { label: string; url: string }, foot: string) {
  return `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#111">
  <p style="font-size:18px;font-weight:600;margin:0 0 12px">${esc(title)}</p>
  ${lines.map((l) => `<p style="color:#444;line-height:1.55;margin:0 0 10px">${esc(l)}</p>`).join("")}
  <p style="margin:22px 0"><a href="${esc(cta.url)}" style="background:#6366f1;color:#fff;padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:600">${esc(cta.label)}</a></p>
  <p style="color:#888;font-size:12px;line-height:1.5">${esc(foot)}<br>If the button doesn't work, paste this link into your browser:<br><span style="word-break:break-all">${esc(cta.url)}</span></p>
</div>`;
}

/* ------------------------------------------------------------------ invites */
export async function createInvite(opts: { ws: string; email: string; role: Role; inviter: User; appUrl: string }) {
  const email = opts.email.toLowerCase().trim();
  await db.revokeTokensFor("invite", email, opts.ws); // re-inviting replaces the old link
  const raw = newToken();
  const t: AuthToken = { id: "inv_" + crypto.randomBytes(6).toString("hex"), kind: "invite", tokenHash: hashToken(raw), email, workspaceId: opts.ws, role: opts.role, createdBy: opts.inviter.id, createdAt: Date.now(), expiresAt: Date.now() + INVITE_DAYS * 864e5 };
  await db.addToken(t);
  const url = `${opts.appUrl}/invite/${raw}`;
  const ws = await db.workspace(opts.ws);
  let emailed = false, emailError: string | undefined;
  if (emailConfigured()) {
    try {
      await sendEmail([email], `${opts.inviter.name} invited you to ${ws?.name} on AuraFlow`,
        `${opts.inviter.name} (${opts.inviter.email}) invited you to join "${ws?.name}" as ${opts.role}.\n\nAccept: ${url}\n\nThe link expires in ${INVITE_DAYS} days.`,
        emailHtml(`Join ${ws?.name} on AuraFlow`, [`${opts.inviter.name} (${opts.inviter.email}) invited you to join the workspace "${ws?.name}" as ${opts.role}.`, "AuraFlow is an AI studio for producing and publishing ASMR YouTube videos."],
          { label: "Accept invitation", url }, `This invitation expires in ${INVITE_DAYS} days. If you weren't expecting it, you can ignore this email.`));
      emailed = true;
    } catch (e) { emailError = (e as Error).message; }
  }
  // Without SMTP the Owner gets the link back to share manually (it is shown only to them, once).
  return { invite: publicInvite(t), emailed, emailError, link: emailed ? undefined : url };
}

export const publicInvite = (t: AuthToken) => ({ id: t.id, email: t.email, role: t.role, createdAt: t.createdAt, expiresAt: t.expiresAt });

/** For the /invite/<token> page: enough to show what the invite is for, nothing else. */
export async function lookupInvite(raw: string) {
  const t = await db.tokenByHash(hashToken(raw));
  if (!t || t.kind !== "invite") return { state: "invalid" as const };
  if (t.revokedAt) return { state: "revoked" as const };
  if (t.usedAt) return { state: "used" as const };
  if (t.expiresAt < Date.now()) return { state: "expired" as const };
  const [ws, inviter, existing] = await Promise.all([db.workspace(t.workspaceId!), t.createdBy ? db.userById(t.createdBy) : undefined, db.userByEmail(t.email)]);
  return { state: "valid" as const, email: t.email, role: t.role, workspace: ws?.name, inviter: inviter?.name, hasAccount: !!existing };
}

/** Consumes the invite and adds `user` to the workspace. The signed-in email must match the invited email. */
export async function acceptInvite(raw: string, user: User) {
  const t = await db.tokenByHash(hashToken(raw));
  if (!t || t.kind !== "invite") throw new HttpError(404, "This invitation link is not valid.");
  if (t.email !== user.email) throw new HttpError(403, `This invitation was sent to ${t.email}. Sign in with that email to accept it.`);
  const used = await db.consumeToken(t.tokenHash);
  if (!used) throw new HttpError(410, "This invitation was already used, cancelled or has expired. Ask the workspace owner for a new one.");
  const current = await db.role(user.id, t.workspaceId!);
  if (!current) await db.setMember(user.id, t.workspaceId!, t.role!); // never downgrade someone already in the workspace
  return { workspaceId: t.workspaceId!, role: current ?? t.role! };
}

/* ------------------------------------------------------------------ password reset */
/** Always resolves the same way whether or not the email exists (no account enumeration). */
export async function requestPasswordReset(emailIn: string, appUrl: string) {
  const email = emailIn.toLowerCase().trim();
  const u = await db.userByEmail(email);
  if (!u) return;
  if ((await db.countTokensSince("reset", email, Date.now() - 3600e3)) >= 3) return; // max 3 emails / hour / account
  await db.revokeTokensFor("reset", email); // only the newest link works
  const raw = newToken();
  await db.addToken({ id: "rst_" + crypto.randomBytes(6).toString("hex"), kind: "reset", tokenHash: hashToken(raw), email, userId: u.id, createdAt: Date.now(), expiresAt: Date.now() + RESET_MIN * 60e3 });
  const url = `${appUrl}/reset/${raw}`;
  if (!emailConfigured()) {
    // Self-hosted without SMTP: the server admin can read the link from the server log.
    console.warn(`[auth] SMTP not configured. Password reset link for ${email} (valid ${RESET_MIN} min): ${url}`);
    return;
  }
  await sendEmail([email], "Reset your AuraFlow password",
    `Someone asked to reset the password for ${email}.\n\nReset: ${url}\n\nThe link works once and expires in ${RESET_MIN} minutes. If it wasn't you, ignore this email; your password stays the same.`,
    emailHtml("Reset your password", [`Someone asked to reset the password for ${email}.`, "If it was you, choose a new password with the button below."],
      { label: "Choose a new password", url }, `The link works once and expires in ${RESET_MIN} minutes. If you didn't ask for this, ignore this email; your password stays the same.`)).catch((e) => console.error("[auth] reset email failed:", e.message));
}

export async function checkResetToken(raw: string) {
  const t = await db.tokenByHash(hashToken(raw));
  return !!t && t.kind === "reset" && !t.usedAt && !t.revokedAt && t.expiresAt > Date.now();
}

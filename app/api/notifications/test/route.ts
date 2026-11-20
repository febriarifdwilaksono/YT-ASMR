import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { sendTelegram, sendEmail } from "@/lib/server/notify";
export const dynamic = "force-dynamic";
/** POST {channel:"telegram"|"email"} sends a test message with the saved settings. */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Owner"); const { channel } = await req.json();
  const n = (await db.settings(ws)).notify || {};
  const name = (await db.workspace(ws))?.name || "";
  try {
    if (channel === "telegram") {
      if (!n.telegramToken || !n.telegramChatId) return json({ ok: false, error: "Save a bot token and chat ID first" }, 400);
      await sendTelegram(n.telegramToken, n.telegramChatId, `✅ <b>AuraFlow is connected</b>\nAlerts for <i>${name.replace(/[<>&]/g, "")}</i> will arrive here.`);
    } else if (channel === "email") {
      if (!n.emails?.length) return json({ ok: false, error: "Add at least one email first" }, 400);
      await sendEmail(n.emails, "[AuraFlow] Test notification", `Alerts for ${name} will arrive at this address.`, `<p>✅ <b>AuraFlow is connected.</b></p><p>Alerts for ${name.replace(/[<>&]/g, "")} will arrive at this address.</p>`);
    } else return json({ ok: false, error: "unknown channel" }, 400);
    return json({ ok: true });
  } catch (e) { return json({ ok: false, error: (e as Error).message }, 502); }
});

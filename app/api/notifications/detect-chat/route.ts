import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { detectTelegramChat } from "@/lib/server/notify";
export const dynamic = "force-dynamic";
/** POST {token?} → finds the chat that last messaged the bot and saves it. */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Owner"); const b = await req.json().catch(() => ({}));
  const cur = (await db.settings(ws)).notify || {};
  const token = typeof b.token === "string" && b.token && !b.token.startsWith("••••") ? b.token.trim() : cur.telegramToken;
  if (!token) return json({ error: "Paste your bot token first" }, 400);
  try {
    const chat = await detectTelegramChat(token);
    await db.saveSettings(ws, { notify: { ...cur, telegramToken: token, telegramChatId: chat.chatId } });
    return json(chat);
  } catch (e) { return json({ error: (e as Error).message }, 400); }
});

"use client";
import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Send, Loader2, Search, Mail, MessageCircle } from "lucide-react";
import { Card, CardHead, Badge, Toggle } from "./ui";
import { api, post } from "@/lib/api";

type Item = { id: string; kind: string; title: string; body: string; link?: string; severity: "critical" | "warning" | "success" | "info"; createdAt: number; read: boolean; delivered?: Record<string, string> };
const DOT = { critical: "bg-rose-500", warning: "bg-amber-400", success: "bg-emerald-400", info: "bg-sky-400" };
const ago = (t: number) => { const s = (Date.now() - t) / 1000; return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };

/** Header bell: polls every 20s, shows unread count, opens a dropdown; clicking an item follows its link. */
export function NotificationBell({ workspaceId, go }: { workspaceId: string; go: (view: string) => void }) {
  const [data, setData] = useState<{ items: Item[]; unread: number }>({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!workspaceId) return;
    const load = () => api<{ items: Item[]; unread: number }>("/api/notifications").then(setData).catch(() => {});
    load(); const t = setInterval(load, 20000); return () => clearInterval(t);
  }, [workspaceId]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  const markRead = async () => { setData((d) => ({ items: d.items.map((i) => ({ ...i, read: true })), unread: 0 })); await post("/api/notifications/read", {}).catch(() => {}); };
  return (
    <div ref={ref} className="relative">
      <button onClick={() => { setOpen(!open); }} className="relative rounded-lg p-2 text-white/60 hover:bg-white/5 hover:text-white" aria-label="Notifications">
        <Bell className="h-4 w-4" />
        {data.unread > 0 && <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-violet-500 px-1 text-[9px] font-bold">{data.unread > 9 ? "9+" : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-white/10 bg-[#0E1017] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <p className="text-sm font-medium">Notifications</p>
            <div className="flex items-center gap-3">
              {data.unread > 0 && <button onClick={markRead} className="flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"><CheckCheck className="h-3.5 w-3.5" />Mark all read</button>}
              <button onClick={() => { setOpen(false); go("settings:Notifications"); }} className="text-xs text-white/40 hover:text-white">Settings</button>
            </div>
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {!data.items.length && <p className="p-8 text-center text-sm text-white/40">No notifications yet</p>}
            {data.items.map((n) => (
              <button key={n.id} onClick={() => { setOpen(false); const v = n.link?.match(/view=([a-z]+)/)?.[1]; if (v) go(v); }} className={`flex w-full gap-3 border-b border-white/5 px-4 py-3 text-left hover:bg-white/[.03] ${n.read ? "opacity-60" : ""}`}>
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[n.severity]}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-white">{n.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-xs text-white/50">{n.body}</span>
                  <span className="mt-1 flex flex-wrap gap-2 font-mono text-[10px] text-white/35">
                    {ago(n.createdAt)}
                    {n.delivered && Object.entries(n.delivered).map(([k, v]) => <span key={k} title={v} className={v === "ok" ? "text-emerald-400/70" : "text-rose-400/80"}>{k} {v === "ok" ? "✓" : "✗"}</span>)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type NSettings = { telegramToken: string; telegramChatId: string; emails: string[]; emailServer: boolean; events: { kind: string; label: string; telegram: boolean; email: boolean }[] };

/** Settings tab: Telegram + email destinations and the per-event matrix. Owner only. */
export function NotificationSettings({ isOwner }: { isOwner: boolean }) {
  const [s, setS] = useState<NSettings | null>(null);
  const [token, setToken] = useState("");
  const [emails, setEmails] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  useEffect(() => { if (isOwner) api<NSettings>("/api/notifications/settings").then((d) => { setS(d); setToken(d.telegramToken); setEmails(d.emails.join(", ")); }).catch(() => {}); }, [isOwner]);
  if (!isOwner) return <Card className="p-8 text-center text-sm text-white/50">Only workspace Owners can change notification settings. You still get in-app notifications in the bell.</Card>;
  if (!s) return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-white/30" /></div>;
  const save = async (patch: object) => { try { const d = await post<NSettings>("/api/notifications/settings", patch, "PUT"); setS(d); setToken(d.telegramToken); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } };
  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setMsg(null); try { await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } setBusy(""); };
  const input = "w-full rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-sm outline-none focus:border-indigo-500/50";
  return (
    <div className="space-y-5">
      {msg && <p className={`rounded-lg px-3 py-2 text-xs ${msg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>{msg.text}</p>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHead title="Telegram" sub="Instant alerts on your phone" right={s.telegramChatId ? <Badge tone="green">Connected</Badge> : <Badge>Not set</Badge>} />
          <div className="space-y-3 p-5">
            <ol className="list-decimal space-y-1 pl-4 text-xs text-white/50">
              <li>Open <span className="text-white/80">@BotFather</span> in Telegram → <span className="font-mono">/newbot</span> → copy the token.</li>
              <li>Open your new bot and press <span className="text-white/80">Start</span> (or add it to a team group).</li>
              <li>Paste the token below and click <span className="text-white/80">Detect chat</span>.</li>
            </ol>
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AA…" className={`${input} font-mono`} />
            <div className="flex flex-wrap items-center gap-2">
              <button disabled={!!busy} onClick={() => run("detect", async () => { const r = await post<{ chatId: string; name: string }>("/api/notifications/detect-chat", { token }); setS({ ...s, telegramChatId: r.chatId, telegramToken: "••••" + token.slice(-4) }); setToken("••••" + token.slice(-4)); setMsg({ ok: true, text: `Connected to "${r.name}" (chat ${r.chatId})` }); })} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5">{busy === "detect" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}Detect chat</button>
              <button disabled={!!busy || !s.telegramChatId} onClick={() => run("tg", async () => { const r = await post<{ ok: boolean; error?: string }>("/api/notifications/test", { channel: "telegram" }); setMsg({ ok: r.ok, text: r.ok ? "Test message sent to Telegram" : r.error || "Failed" }); })} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5 disabled:opacity-40">{busy === "tg" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}Send test</button>
              {s.telegramChatId && <span className="font-mono text-[11px] text-white/40">chat {s.telegramChatId}</span>}
            </div>
          </div>
        </Card>
        <Card>
          <CardHead title="Email" sub="Up to 10 recipients, comma separated" right={s.emailServer ? <Badge tone="green">Mail server ready</Badge> : <Badge tone="amber">SMTP not configured</Badge>} />
          <div className="space-y-3 p-5">
            {!s.emailServer && <p className="text-xs text-amber-300/80">The server admin must set SMTP_URL and EMAIL_FROM (see .env.example). Recipients can be saved now.</p>}
            <input value={emails} onChange={(e) => setEmails(e.target.value)} onBlur={() => save({ emails: emails.split(/[,\s]+/).filter(Boolean) })} placeholder="you@studio.com, editor@studio.com" className={input} />
            <button disabled={!!busy || !s.emailServer} onClick={() => run("mail", async () => { if (!(await save({ emails: emails.split(/[,\s]+/).filter(Boolean) }))) return; const r = await post<{ ok: boolean; error?: string }>("/api/notifications/test", { channel: "email" }); setMsg({ ok: r.ok, text: r.ok ? "Test email sent" : r.error || "Failed" }); })} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5 disabled:opacity-40">{busy === "mail" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}Send test email</button>
          </div>
        </Card>
      </div>
      <Card>
        <CardHead title="What to send where" sub="Everything always appears in the in-app bell. Repeats of the same alert are suppressed (sync 24h, insights 3 days, YPP 7 days)." />
        <div className="p-2">
          <div className="grid grid-cols-[1fr_80px_80px] items-center gap-2 px-3 py-2 text-[11px] uppercase tracking-wider text-white/35">
            <span>Event</span><span className="flex items-center justify-center gap-1"><MessageCircle className="h-3 w-3" />Telegram</span><span className="flex items-center justify-center gap-1"><Mail className="h-3 w-3" />Email</span>
          </div>
          {s.events.map((e) => (
            <div key={e.kind} className="grid grid-cols-[1fr_80px_80px] items-center gap-2 rounded-lg px-3 py-2.5 hover:bg-white/[.02]">
              <span className="text-sm text-white/80">{e.label}</span>
              {(["telegram", "email"] as const).map((ch) => (
                <span key={ch} className="flex justify-center"><Toggle on={e[ch]} set={(v) => { const events = Object.fromEntries(s.events.map((x) => [x.kind, { telegram: x.telegram, email: x.email }])); events[e.kind][ch] = v; setS({ ...s, events: s.events.map((x) => (x.kind === e.kind ? { ...x, [ch]: v } : x)) }); save({ events }); }} /></span>
              ))}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

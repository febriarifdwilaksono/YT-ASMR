"use client";
import { useEffect, useState } from "react";
import { api, post, setWorkspace } from "@/lib/api";
import { LogOut, LayoutDashboard, Tv, Sparkles, ListVideo, TrendingUp, Settings as Cog, ChevronsLeft, ChevronsUpDown, Search, Menu, X, Waves } from "lucide-react";
import Overview from "@/components/Overview";
import Channels from "@/components/Channels";
import Studio from "@/components/Studio";
import { Queue, Growth, Settings } from "@/components/Others";
import { type Channel } from "@/lib/data";
import type { Insight } from "@/components/Insights";
import { NotificationBell } from "@/components/Notifications";
import { UsageWidget } from "@/components/Billing";

type WS = { id: string; name: string; plan: string; members: number; role: string };

const NAV = [
  { id: "overview", l: "Overview", i: LayoutDashboard },
  { id: "channels", l: "Channel Projects", i: Tv },
  { id: "studio", l: "1-Click Studio", i: Sparkles },
  { id: "queue", l: "Queue & Schedule", i: ListVideo },
  { id: "growth", l: "Growth Lab", i: TrendingUp },
  { id: "settings", l: "API & Settings", i: Cog },
];
const TITLES: Record<string, string> = { overview: "Welcome back", channels: "Channel Projects", studio: "1-Click Studio", queue: "Queue & Schedule", growth: "Growth Lab", settings: "API & Settings" };
const YT_MSG: Record<string, string> = {
  ok: "✅ YouTube channel connected",
  missing_client: "⚠ Add your Google OAuth Client ID & Secret first",
  no_refresh_token: "⚠ Google returned no refresh token — remove the app at myaccount.google.com/permissions and retry",
  already_linked: "⚠ That YouTube channel is already linked to another project",
  bad_state: "⚠ Connection expired, try again",
};

export default function App() {
  const [view, setView] = useState("overview");
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [me, setMe] = useState<{ name: string; email: string } | null>(null);
  const [workspaces, setWorkspaces] = useState<WS[]>([]);
  const [ws, setWs] = useState<WS>({ id: "", name: "Loading…", plan: "", members: 0, role: "Viewer" });
  const [wsOpen, setWsOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [active, setActive] = useState("");
  const [toasts, setToasts] = useState<string[]>([]);
  const [preset, setPreset] = useState<{ niche?: string; prompt?: string; at: number } | null>(null);
  const [settingsTab, setSettingsTab] = useState<string | undefined>();
  const [autoPlan, setAutoPlan] = useState<string | undefined>();

  const go = (v: string) => { setView(v); setMobile(false); if (v !== "settings") setSettingsTab(undefined); };
  const open = (id: string) => { setActive(id); go("studio"); };
  const notify = (s: string) => { setToasts((t) => [...t, s]); setTimeout(() => setToasts((t) => t.slice(1)), 5000); };

  useEffect(() => {
    api<{ user: { name: string; email: string }; workspaces: WS[] }>("/api/auth/me").then((d) => {
      setMe(d.user); setWorkspaces(d.workspaces);
      let saved: string | null = null;
      try { saved = localStorage.getItem("af_ws"); } catch {}
      setWs(d.workspaces.find((w) => w.id === saved) ?? d.workspaces[0]);
    }).catch(() => {});
    const q = new URLSearchParams(window.location.search);
    if (q.get("view")) setView(q.get("view")!);
    if (q.get("tab") === "Billing") setSettingsTab("Billing & Usage");
    if (/^(starter|pro|agency)$/.test(q.get("plan") || "")) setAutoPlan(q.get("plan")!);
    const co = q.get("checkout");
    if (co) { setTimeout(() => notify(co === "success" ? "🎉 Payment received. Your plan updates within a few seconds." : "Checkout cancelled, nothing was charged."), 300); window.history.replaceState(null, "", "/"); }
    const yt = q.get("yt");
    if (yt) { setTimeout(() => notify(YT_MSG[yt] || "⚠ YouTube: " + yt), 300); window.history.replaceState(null, "", "/"); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ws?.id) return;
    try { localStorage.setItem("af_ws", ws.id); } catch {}
    setWorkspace(ws.id); setLoaded(false);
    api<Channel[]>("/api/channels").then((cs) => { setChannels(cs); setActive((a) => (cs.some((c) => c.id === a) ? a : cs[0]?.id ?? "")); }).catch(() => setChannels([])).finally(() => setLoaded(true));
  }, [ws?.id]);

  const saveChannels = async (next: Channel[]) => {
    for (const c of next.filter((n) => !channels.some((o) => o.id === n.id))) {
      try { const created = await post<Channel>("/api/channels", c); setChannels((cs) => [...cs, created]); setActive((a) => a || created.id); notify(`📁 Channel project "${created.name}" created`); }
      catch (e) { notify("⚠ " + (e as Error).message); }
    }
  };
  const sync = async () => {
    try {
      const r = await post<{ results: { ok: boolean; error?: string }[]; channels: Channel[] }>("/api/analytics/sync", {});
      setChannels(r.channels);
      const ok = r.results.filter((x) => x.ok).length, bad = r.results.length - ok;
      notify(r.results.length ? `📊 Synced ${ok} channel(s) from YouTube${bad ? ` · ${bad} failed (${r.results.find((x) => !x.ok)?.error?.slice(0, 60)})` : ""}` : "⚠ No channel connected to YouTube yet — go to API & Settings → YouTube Accounts");
    } catch (e) { notify("⚠ " + (e as Error).message); }
  };
  const onInsight = (i: Insight) => {
    if (i.channelId) setActive(i.channelId);
    const a = i.action; if (!a) return;
    if (a.kind === "studio") { setPreset({ niche: a.niche, prompt: a.prompt, at: Date.now() }); go("studio"); }
    else if (a.kind === "connect") { setSettingsTab("YouTube Accounts"); go("settings"); }
    else if (a.kind === "settings") { setSettingsTab("Channel Treatment"); go("settings"); }
    else go(a.kind);
  };
  // Must happen during render: child components (bell, usage widget) fetch in their own effects,
  // which run BEFORE this component's effects.
  if (ws.id) setWorkspace(ws.id);
  const channel = channels.find((c) => c.id === active) ?? channels[0];
  const empty = loaded && !channels.length && !["settings", "channels"].includes(view);

  const Side = (
    <aside className={`flex h-full flex-col border-r border-white/10 bg-[#0B0C12]/90 backdrop-blur-xl transition-all ${collapsed ? "w-[72px]" : "w-[240px]"}`}>
      <div className="flex h-16 items-center gap-2.5 px-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-600/30"><Waves className="h-5 w-5" /></div>
        {!collapsed && <div><p className="text-sm font-semibold leading-tight">AuraFlow</p><p className="text-[10px] uppercase tracking-widest text-white/40">Studio</p></div>}
        <button onClick={() => setCollapsed(!collapsed)} className="ml-auto hidden rounded-md p-1 text-white/40 hover:bg-white/5 hover:text-white lg:block"><ChevronsLeft className={`h-4 w-4 transition ${collapsed ? "rotate-180" : ""}`} /></button>
      </div>

      {!collapsed && (
        <div className="relative px-3">
          <button onClick={() => setWsOpen(!wsOpen)} className="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-left hover:bg-white/5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-xs font-semibold">{ws.name[0]}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{ws.name}</p><p className="truncate text-[10px] text-white/40">{ws.role} · {ws.plan}</p></div>
            <ChevronsUpDown className="h-3.5 w-3.5 text-white/40" />
          </button>
          {wsOpen && (
            <div className="absolute left-3 right-3 z-40 mt-1 rounded-xl border border-white/10 bg-[#0E1017] p-1 shadow-2xl">
              {workspaces.map((w) => <button key={w.id} onClick={() => { setWs(w); setWsOpen(false); }} className={`block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/5 ${w.id === ws.id ? "bg-white/5" : ""}`}>{w.name}<span className="block text-[10px] text-white/40">{w.role} · {w.members} members</span></button>)}
              <button onClick={async () => { const name = window.prompt("Workspace name"); if (!name) return; const w = await post<WS>("/api/workspaces", { name }); setWorkspaces((x) => [...x, w]); setWs(w); setWsOpen(false); }} className="block w-full rounded-lg px-3 py-2 text-left text-xs text-indigo-300 hover:bg-white/5">+ Create workspace</button>
            </div>
          )}
        </div>
      )}

      <nav className="mt-4 space-y-0.5 px-3">
        {NAV.map((n) => (
          <button key={n.id} onClick={() => go(n.id)} title={n.l} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${view === n.id ? "bg-white/[.07] text-white" : "text-white/55 hover:bg-white/[.04] hover:text-white"}`}>
            <n.i className={`h-4 w-4 shrink-0 ${view === n.id ? "text-indigo-400" : ""}`} />{!collapsed && n.l}
            {!collapsed && n.id === "channels" && <span className="ml-auto font-mono text-[10px] text-white/35">{channels.length}</span>}
          </button>
        ))}
      </nav>

      {!collapsed && (
        <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-3">
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/30">Channels</p>
          {channels.map((c) => (
            <button key={c.id} onClick={() => open(c.id)} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs transition ${active === c.id && view === "studio" ? "bg-white/[.05] text-white" : "text-white/55 hover:text-white"}`}>
              <span className={`h-2 w-2 shrink-0 rounded-full bg-gradient-to-br ${c.color}`} /><span className="truncate">{c.name}</span>
              {c.status === "Monetized" && <span className="ml-auto text-[10px] text-emerald-400">$</span>}
            </button>
          ))}
        </div>
      )}
      {collapsed && <div className="flex-1" />}

      {!collapsed && (
        <div className="m-3 space-y-3 rounded-xl border border-white/10 bg-white/[.02] p-3">
          <div className="flex items-center gap-2 text-xs"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" /></span>FFmpeg Engine: <span className="text-emerald-400">Online</span></div>
          {ws.id && <UsageWidget key={ws.id + view} workspaceId={ws.id} go={() => { setSettingsTab("Billing & Usage"); setView("settings"); }} />}
        </div>
      )}
    </aside>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      <div className="hidden lg:block">{Side}</div>
      {mobile && <div className="fixed inset-0 z-50 flex lg:hidden"><div className="h-full">{Side}</div><div className="flex-1 bg-black/60" onClick={() => setMobile(false)} /></div>}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-30 flex h-16 shrink-0 items-center gap-3 border-b border-white/10 bg-obsidian/70 px-4 backdrop-blur-xl md:px-6">
          <button onClick={() => setMobile(true)} className="rounded-lg p-1.5 text-white/60 lg:hidden"><Menu className="h-5 w-5" /></button>
          <div className="min-w-0"><h2 className="truncate text-base font-semibold">{TITLES[view]}</h2><p className="hidden text-[11px] text-white/40 sm:block">{ws.name}{(view === "studio" || view === "growth") && channel ? ` · ${channel.name}` : ""}</p></div>
          <div className="ml-auto hidden max-w-xs flex-1 items-center gap-2 rounded-lg border border-white/10 bg-white/[.03] px-3 py-1.5 md:flex"><Search className="h-3.5 w-3.5 text-white/35" /><input placeholder="Search videos, channels, niches…" className="w-full bg-transparent text-xs outline-none placeholder:text-white/30" /><kbd className="font-mono text-[10px] text-white/30">⌘K</kbd></div>
          <NotificationBell workspaceId={ws.id} go={(v) => { if (v.startsWith("settings:")) { setSettingsTab(v.split(":")[1]); setView("settings"); } else go(v); }} />
          <div className="relative">
            <button onClick={() => setMenu(!menu)} className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-semibold">{(me?.name || "?")[0].toUpperCase()}</button>
            {menu && (
              <div className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-white/10 bg-[#0E1017] p-1 shadow-2xl">
                <div className="px-3 py-2"><p className="truncate text-sm">{me?.name}</p><p className="truncate text-xs text-white/40">{me?.email}</p></div>
                <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-white/70 hover:bg-white/5"><LogOut className="h-4 w-4" />Sign out</button>
              </div>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1400px] p-4 md:p-6">
            {empty ? (
              <div className="flex flex-col items-center gap-3 py-24 text-center">
                <p className="text-lg font-medium">No channel projects yet</p>
                <p className="text-sm text-white/50">Create your first channel project to start producing videos.</p>
                <button onClick={() => go("channels")} className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-sm">+ New Channel Project</button>
              </div>
            ) : (
              <>
                {view === "overview" && <Overview channels={channels} go={go} open={open} sync={sync} onInsight={onInsight} />}
                {view === "channels" && <Channels channels={channels} setChannels={saveChannels} open={open} configure={(id) => { setActive(id); go("settings"); }} />}
                {view === "studio" && channel && <Studio channel={channel} channels={channels} setActive={setActive} notify={notify} preset={preset} />}
                {view === "queue" && <Queue channels={channels} notify={notify} />}
                {view === "growth" && channel && <Growth channel={channel} onInsight={onInsight} />}
                {view === "settings" && ws.id && <Settings key={(channel?.id || "") + ws.id} channels={channels} channel={channel} role={ws.role} initialTab={settingsTab} autoPlan={autoPlan} />}
              </>
            )}
          </div>
        </div>
      </main>

      <div className="fixed bottom-5 right-5 z-50 space-y-2">
        {toasts.map((t, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0E1017]/95 px-4 py-3 text-sm shadow-2xl backdrop-blur">{t}<button onClick={() => setToasts((x) => x.filter((_, k) => k !== i))}><X className="h-3.5 w-3.5 text-white/40" /></button></div>
        ))}
      </div>
    </div>
  );
}

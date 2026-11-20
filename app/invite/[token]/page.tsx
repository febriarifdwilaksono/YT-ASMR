"use client";
import { useEffect, useState } from "react";
import { Loader2, UserPlus, LogIn, Check } from "lucide-react";
import { AuthShell, authInput, authButton, Msg } from "@/components/AuthShell";

type Info = { state: "valid" | "invalid" | "expired" | "used" | "revoked"; email?: string; role?: string; workspace?: string; inviter?: string; hasAccount?: boolean };
const DEAD: Record<string, string> = {
  invalid: "This invitation link is not valid.", expired: "This invitation has expired.",
  used: "This invitation was already accepted.", revoked: "This invitation was cancelled by the workspace owner.",
};

export default function Invite({ params }: { params: { token: string } }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [me, setMe] = useState<{ email: string; name: string } | null | undefined>(undefined);
  const [f, setF] = useState({ name: "", password: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(`/api/invites/lookup?token=${encodeURIComponent(params.token)}`).then((r) => r.json()).then(setInfo).catch(() => setInfo({ state: "invalid" }));
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((d) => setMe(d?.user ?? null)).catch(() => setMe(null));
  }, [params.token]);

  const call = async (url: string, body: object) => {
    setBusy(true); setErr("");
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { try { if (d.workspaceId) localStorage.setItem("af_ws", d.workspaceId); } catch {} window.location.href = "/"; }
    else { setErr(d.error || "Something went wrong"); setBusy(false); }
  };

  if (!info || me === undefined) return <AuthShell title="Loading invitation…"><div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-white/30" /></div></AuthShell>;
  if (info.state !== "valid") return <AuthShell title="Invitation unavailable" foot={<a href="/login" className="text-indigo-300">Go to sign in</a>}><Msg>{DEAD[info.state]}</Msg><p className="text-xs text-white/45">Ask the workspace owner to send a new invitation.</p></AuthShell>;

  const sub = <>{info.inviter ? `${info.inviter} invited you` : "You're invited"} to <b className="text-white">{info.workspace}</b> as <b className="text-white">{info.role}</b></>;
  const next = encodeURIComponent(`/invite/${params.token}`);

  // Signed in as the invited person → one click.
  if (me && me.email === info.email) return (
    <AuthShell title={`Join ${info.workspace}`} sub={sub}>
      <p className="text-sm text-white/60">Signed in as <b className="text-white">{me.email}</b></p>
      {err && <Msg>{err}</Msg>}
      <button disabled={busy} onClick={() => call("/api/invites/accept", { token: params.token })} className={authButton}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Accept invitation</button>
    </AuthShell>
  );
  // Signed in as somebody else.
  if (me) return (
    <AuthShell title={`Join ${info.workspace}`} sub={sub}>
      <Msg>This invitation is for <b>{info.email}</b>, but you're signed in as <b>{me.email}</b>.</Msg>
      <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.reload(); }} className={authButton}><LogIn className="h-4 w-4" />Sign out and continue as {info.email}</button>
    </AuthShell>
  );
  // Existing account → sign in first, then come back here.
  if (info.hasAccount) return (
    <AuthShell title={`Join ${info.workspace}`} sub={sub}>
      <p className="text-sm text-white/60">You already have an AuraFlow account for <b className="text-white">{info.email}</b>. Sign in to accept.</p>
      <a href={`/login?email=${encodeURIComponent(info.email!)}&next=${next}`} className={authButton}><LogIn className="h-4 w-4" />Sign in to accept</a>
    </AuthShell>
  );
  // New person → create the account right here; the email is fixed to the invited one.
  return (
    <AuthShell title={`Join ${info.workspace}`} sub={sub}>
      <form onSubmit={(e) => { e.preventDefault(); call("/api/auth/signup", { email: info.email, name: f.name, password: f.password, inviteToken: params.token }); }} className="space-y-3">
        <input className={authInput} value={info.email} disabled aria-label="Email" />
        <input className={authInput} placeholder="Your name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className={authInput} type="password" autoComplete="new-password" required minLength={8} placeholder="Create a password (min. 8 characters)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <p className="text-[11px] leading-relaxed text-white/40">By creating an account you agree to the <a href="/terms" target="_blank" className="text-indigo-300 hover:underline">Terms</a> and <a href="/privacy" target="_blank" className="text-indigo-300 hover:underline">Privacy Policy</a>.</p>
        {err && <Msg>{err}</Msg>}
        <button disabled={busy} className={authButton}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}Create account & join</button>
      </form>
    </AuthShell>
  );
}

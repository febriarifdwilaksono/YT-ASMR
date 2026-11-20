"use client";
import { useEffect, useState } from "react";
import { Loader2, KeyRound } from "lucide-react";
import { AuthShell, authInput, authButton, Msg } from "@/components/AuthShell";

export default function Reset({ params }: { params: { token: string } }) {
  const [valid, setValid] = useState<boolean | null>(null);
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { fetch(`/api/auth/reset?token=${encodeURIComponent(params.token)}`).then((r) => r.json()).then((d) => setValid(!!d.valid)).catch(() => setValid(false)); }, [params.token]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if (pw !== pw2) return setErr("The two passwords don't match");
    setBusy(true);
    const r = await fetch("/api/auth/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: params.token, password: pw }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) window.location.href = "/"; else { setErr(d.error || "Something went wrong"); setBusy(false); }
  };
  return (
    <AuthShell title="Choose a new password" sub="All other devices will be signed out" foot={<a href="/login" className="text-indigo-300 hover:text-indigo-200">Back to sign in</a>}>
      {valid === null && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-white/30" /></div>}
      {valid === false && <><Msg>This reset link was already used or has expired.</Msg><a href="/forgot" className={authButton}>Request a new link</a></>}
      {valid && (
        <form onSubmit={submit} className="space-y-3">
          <input className={authInput} type="password" autoComplete="new-password" required minLength={8} placeholder="New password (min. 8 characters)" value={pw} onChange={(e) => setPw(e.target.value)} />
          <input className={authInput} type="password" autoComplete="new-password" required placeholder="Repeat new password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          {err && <Msg>{err}</Msg>}
          <button disabled={busy} className={authButton}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}Save password & sign in</button>
        </form>
      )}
    </AuthShell>
  );
}

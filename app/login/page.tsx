"use client";
import { useEffect, useState } from "react";
import { Waves, Loader2, ArrowRight } from "lucide-react";

export default function Login() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [f, setF] = useState({ email: "", password: "", name: "", workspace: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState("/");
  const [plan, setPlan] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("email")) setF((x) => ({ ...x, email: q.get("email")! }));
    if (q.get("mode") === "signup") setMode("signup");
    const pl = q.get("plan") || ""; if (/^(starter|pro|agency)$/.test(pl)) setPlan(pl);
    const n = q.get("next") || "/";
    setNext(n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/"); // same-site paths only
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) window.location.href = mode === "signup" && plan ? `/?view=settings&tab=Billing&plan=${plan}` : next; else { setErr(d.error || "Something went wrong"); setBusy(false); }
  };
  const input = "w-full rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500/60";
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="pointer-events-none fixed left-1/2 top-1/3 h-96 w-96 -translate-x-1/2 rounded-full bg-violet-600/20 blur-3xl" />
      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-600/30"><Waves className="h-6 w-6" /></div>
          <h1 className="mt-4 text-xl font-semibold">{mode === "login" ? "Welcome back to AuraFlow" : "Create your studio"}</h1>
          <p className="mt-1 text-sm text-white/50">AI command center for ASMR YouTube channels</p>
        </div>
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-white/10 bg-card/80 p-6 backdrop-blur">
          {mode === "signup" && plan && <p className="rounded-lg bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">You picked the <b className="capitalize">{plan}</b> plan. After creating your account you'll go straight to secure checkout.</p>}
          {mode === "signup" && <>
            <input className={input} placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className={input} placeholder="Workspace name (e.g. My ASMR Studio)" value={f.workspace} onChange={(e) => setF({ ...f, workspace: e.target.value })} />
          </>}
          <input className={input} type="email" autoComplete="email" placeholder="Email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <input className={input} type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "signup" ? "Password (min. 8 characters)" : "Password"} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          {mode === "login" && <div className="-mt-1 text-right"><a href="/forgot" className="text-xs text-white/45 hover:text-indigo-300">Forgot password?</a></div>}
          {mode === "signup" && <p className="text-[11px] leading-relaxed text-white/40">By creating an account you agree to the <a href="/terms" target="_blank" className="text-indigo-300 hover:underline">Terms of Service</a> and <a href="/privacy" target="_blank" className="text-indigo-300 hover:underline">Privacy Policy</a>.</p>}
          {err && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 py-2.5 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}{mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <p className="mt-5 text-center text-sm text-white/50">
          {mode === "login" ? "New here?" : "Already have an account?"}{" "}
          <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setErr(""); }} className="text-indigo-300 hover:text-indigo-200">{mode === "login" ? "Create an account" : "Sign in"}</button>
        </p>
      </div>
    </div>
  );
}

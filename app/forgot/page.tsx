"use client";
import { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { AuthShell, authInput, authButton, Msg } from "@/components/AuthShell";

export default function Forgot() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    await fetch("/api/auth/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => {});
    setBusy(false); setSent(true);
  };
  return (
    <AuthShell title="Reset your password" sub="We'll email you a link to choose a new one" foot={<a href="/login" className="text-indigo-300 hover:text-indigo-200">Back to sign in</a>}>
      {sent ? (
        <Msg ok>If an account exists for <b>{email}</b>, a reset link is on its way. It works once and expires in 60 minutes. Check your spam folder too.</Msg>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <input className={authInput} type="email" autoComplete="email" required placeholder="Your account email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button disabled={busy} className={authButton}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}Send reset link</button>
        </form>
      )}
    </AuthShell>
  );
}

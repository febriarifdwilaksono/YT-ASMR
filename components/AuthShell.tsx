"use client";
import type { ReactNode } from "react";
import { Waves } from "lucide-react";

export const authInput = "w-full rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500/60 disabled:opacity-60";
export const authButton = "flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 py-2.5 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-60";

export function AuthShell({ title, sub, children, foot }: { title: string; sub?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="pointer-events-none fixed left-1/2 top-1/3 h-96 w-96 -translate-x-1/2 rounded-full bg-violet-600/20 blur-3xl" />
      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-600/30"><Waves className="h-6 w-6" /></div>
          <h1 className="mt-4 text-xl font-semibold">{title}</h1>
          {sub && <p className="mt-1 text-sm text-white/50">{sub}</p>}
        </div>
        <div className="space-y-3 rounded-2xl border border-white/10 bg-card/80 p-6 backdrop-blur">{children}</div>
        {foot && <div className="mt-5 text-center text-sm text-white/50">{foot}</div>}
      </div>
    </div>
  );
}
export const Msg = ({ ok, children }: { ok?: boolean; children: ReactNode }) => (
  <p className={`rounded-lg px-3 py-2 text-xs ${ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>{children}</p>
);

import type { ReactNode } from "react";
import { Waves } from "lucide-react";

/** Company details for the legal pages come from env, so each installation shows its own operator. */
export const legal = () => ({
  company: process.env.LEGAL_COMPANY_NAME || "[Your company name]",
  email: process.env.LEGAL_CONTACT_EMAIL || "[contact@yourdomain.com]",
  country: process.env.LEGAL_JURISDICTION || "[country / state]",
  site: process.env.APP_URL || "[https://yourdomain.com]",
  updated: process.env.LEGAL_LAST_UPDATED || "[date]",
  configured: !!(process.env.LEGAL_COMPANY_NAME && process.env.LEGAL_CONTACT_EMAIL && process.env.LEGAL_JURISDICTION),
});

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const l = legal();
  return (
    <div className="min-h-screen">
      <header className="border-b border-white/5">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2.5 px-4">
          <a href="/" className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600"><Waves className="h-3.5 w-3.5" /></span><span className="text-sm font-semibold">AuraFlow</span></a>
          <nav className="ml-auto flex gap-4 text-xs text-white/50"><a href="/terms" className="hover:text-white">Terms</a><a href="/privacy" className="hover:text-white">Privacy</a></nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-12">
        {!l.configured && (
          <p className="mb-8 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
            Draft template. The operator has not filled in their company details yet (LEGAL_COMPANY_NAME, LEGAL_CONTACT_EMAIL, LEGAL_JURISDICTION). Have this text reviewed by a lawyer for your country before accepting customers.
          </p>
        )}
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-white/45">Last updated: {l.updated}</p>
        <div className="legal mt-8 space-y-6 text-[15px] leading-relaxed text-white/75 [&_a]:text-indigo-300 [&_a:hover]:underline [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-white [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">{children}</div>
      </main>
    </div>
  );
}

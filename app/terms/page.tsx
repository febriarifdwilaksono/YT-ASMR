import type { Metadata } from "next";
import { LegalPage, legal } from "@/components/Legal";
export const metadata: Metadata = { title: "Terms of Service · AuraFlow Studio" };
export const dynamic = "force-dynamic";

export default function Terms() {
  const l = legal();
  return (
    <LegalPage title="Terms of Service">
      <p>These terms govern your use of AuraFlow Studio at {l.site} (the &quot;Service&quot;), operated by {l.company}. By creating an account or using the Service you agree to them. If you use the Service for an organization, you confirm you may bind it to these terms.</p>

      <h2>1. The Service</h2>
      <p>AuraFlow helps you plan, generate, render and publish long-form ASMR and ambience videos using third-party AI providers and the YouTube API. Features depend on your plan and on the API keys and accounts you connect.</p>

      <h2>2. Accounts</h2>
      <ul>
        <li>You must be at least 18 and give accurate information.</li>
        <li>You are responsible for activity in your workspaces, for the people you invite and the roles you give them, and for keeping your password and API keys safe.</li>
      </ul>

      <h2>3. Your content and responsibilities</h2>
      <ul>
        <li>You keep ownership of the prompts, brand material and videos you create. You grant us the limited rights needed to store, process and publish them on your behalf.</li>
        <li>You are responsible for what you publish, including compliance with the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a>, YouTube Community Guidelines and monetization policies, copyright law, and the terms of each AI provider you use.</li>
        <li>You must disclose realistic altered or synthetic content where YouTube requires it. The Service sets YouTube&apos;s AI-content disclosure flag on uploads, but you remain responsible for accurate disclosure.</li>
        <li>You may not use the Service for spam, misleading content, impersonation, content that infringes others&apos; rights, or anything illegal.</li>
      </ul>

      <h2>4. No guarantee of results</h2>
      <p>We do not guarantee views, subscribers, YouTube Partner Program approval, monetization or revenue. YouTube decides these independently and may change its policies at any time. Growth insights, cost estimates and price information about third-party models are informational and may be inaccurate.</p>

      <h2>5. Third-party services</h2>
      <p>The Service relies on providers such as Google/YouTube, AI model providers, payment and storage providers. Their availability, pricing and terms are outside our control. Charges from AI providers billed to your own API keys are your responsibility.</p>

      <h2>6. Plans, billing and cancellation</h2>
      <ul>
        <li>Paid plans renew monthly until cancelled and are billed in advance through Stripe. Prices and limits are shown on the pricing page.</li>
        <li>You can cancel at any time in the billing portal; your plan stays active until the end of the paid period, then moves to Free. Except where the law requires otherwise, payments are non-refundable.</li>
        <li>If a payment fails we may limit your workspace to the Free plan after a grace period.</li>
        <li>We may change prices with at least 30 days&apos; notice before your next renewal.</li>
      </ul>

      <h2>7. Suspension and termination</h2>
      <p>We may suspend or close accounts that violate these terms or put the Service, other users or third parties at risk. You may stop using the Service and request deletion of your data at any time (see the <a href="/privacy">Privacy Policy</a>).</p>

      <h2>8. Disclaimer and limitation of liability</h2>
      <p>The Service is provided &quot;as is&quot; without warranties of any kind, to the extent permitted by law. To the maximum extent permitted by law, our total liability for any claim relating to the Service is limited to the amount you paid us in the 12 months before the claim, and we are not liable for indirect or consequential losses, lost profits, lost revenue, or actions taken by YouTube or other platforms against your channels.</p>

      <h2>9. Changes to these terms</h2>
      <p>We may update these terms. We will post the new version here and notify account owners of material changes; continuing to use the Service after they take effect means you accept them.</p>

      <h2>10. Governing law and contact</h2>
      <p>These terms are governed by the laws of {l.country}. Questions: <a href={`mailto:${l.email}`}>{l.email}</a>.</p>
    </LegalPage>
  );
}

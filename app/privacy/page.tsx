import type { Metadata } from "next";
import { LegalPage, legal } from "@/components/Legal";
export const metadata: Metadata = { title: "Privacy Policy · AuraFlow Studio" };
export const dynamic = "force-dynamic";

export default function Privacy() {
  const l = legal();
  return (
    <LegalPage title="Privacy Policy">
      <p>This policy explains what personal data {l.company} (&quot;we&quot;) processes when you use AuraFlow Studio at {l.site} (the &quot;Service&quot;), why, and what choices you have. Contact: <a href={`mailto:${l.email}`}>{l.email}</a>.</p>

      <h2>1. Data we collect</h2>
      <ul>
        <li><b>Account data:</b> name, email address and a hashed password (we never store your password in plain text).</li>
        <li><b>Workspace content:</b> channel projects, prompts, brand guides, generated production plans, videos, thumbnails and audio you create.</li>
        <li><b>Connected YouTube channels:</b> when you connect a channel through Google, we receive an OAuth refresh token and read channel details and YouTube Analytics data (subscribers, views, watch time, revenue estimates where you granted access). With your permission we upload videos and thumbnails to your channel.</li>
        <li><b>API keys you provide</b> for AI providers (for example Anthropic, kie.ai, Google Gemini, OpenAI, fal.ai, ElevenLabs) and notification settings (Telegram bot token and chat ID, alert email addresses).</li>
        <li><b>Billing data:</b> if you subscribe, payments are processed by Stripe. We store your Stripe customer and subscription IDs and plan status, not your card number.</li>
        <li><b>Technical data:</b> a session cookie needed to keep you signed in, and server logs (IP address, timestamps, errors) used for security and debugging.</li>
      </ul>

      <h2>2. How we use it</h2>
      <ul>
        <li>To provide the Service: generate, render, store and publish your videos, show analytics and growth insights, and send the alerts you configure.</li>
        <li>To secure accounts, prevent abuse and fix problems.</li>
        <li>To bill paid plans and send service emails (invitations, password resets, billing notices).</li>
      </ul>
      <p>We do not sell your personal data and do not use your content or YouTube data to train AI models. We do not use YouTube data for advertising.</p>

      <h2>3. Google and YouTube data</h2>
      <p>The Service uses YouTube API Services. By connecting a channel you also agree to the <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a>, and Google&apos;s handling of your data is described in the <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a>. Our use of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
      <p>You can revoke AuraFlow&apos;s access at any time in your Google account under <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">Security → Third-party apps</a>. When access is revoked or you disconnect a channel, we stop using its token and delete it, and we delete stored YouTube analytics for that channel within 30 days.</p>

      <h2>4. Service providers</h2>
      <p>We share data only as needed to run the Service, with: hosting and database providers; object storage (for example Cloudflare R2 or Amazon S3) for rendered videos; the AI providers whose keys you add (your prompts and generated media are sent to them under their own terms); Stripe for payments; the email and Telegram services used for alerts. Some providers process data outside your country; where required we rely on appropriate safeguards such as standard contractual clauses.</p>

      <h2>5. Retention</h2>
      <ul>
        <li>Account and workspace data: while your account is active. You can delete your account yourself at any time in Settings → Team → Your data; deletion is immediate (workspaces where you are the only member are deleted with their videos), and database backups that still contain it roll over within 14 days.</li>
        <li>Rendered videos in storage: kept until you delete them or your workspace is deleted; operators may also apply automatic expiry.</li>
        <li>Billing records: as long as tax law requires.</li>
      </ul>

      <h2>6. Security</h2>
      <p>Connections use HTTPS, passwords are hashed with scrypt, sessions are signed, and access is limited by workspace roles. No system is perfectly secure; if we learn of a breach affecting your data we will notify you as required by law.</p>

      <h2>7. Your rights</h2>
      <p>Depending on where you live (for example under the GDPR or Indonesia&apos;s Personal Data Protection Law), you may have the right to access, correct, export or delete your data, object to or restrict processing, and complain to a data protection authority. You can export your data (JSON) and delete your account yourself in Settings → Team → Your data. For anything else, email <a href={`mailto:${l.email}`}>{l.email}</a> and we will respond within 30 days.</p>

      <h2>8. Children</h2>
      <p>The Service is not intended for anyone under 18, and we do not knowingly collect their data.</p>

      <h2>9. Changes</h2>
      <p>We will post changes here and update the date above. For material changes we will notify account owners by email.</p>
    </LegalPage>
  );
}

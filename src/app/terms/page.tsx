import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { SUPPORT_EMAIL } from "@/components/SiteFooter";

export const metadata: Metadata = { title: "Terms of service | OctaPlaces" };

export default function TermsPage() {
  const mail = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
  return (
    <LegalPage titleKey="terms">
      <p>
        These terms govern your use of OctaPlaces at octaplaces.com (the &quot;Service&quot;). By creating an account or using the Service
        you agree to them on behalf of yourself and the organisation you represent (&quot;you&quot;).
      </p>

      <h2>1. The Service</h2>
      <p>
        OctaPlaces lets you manage Google Business Profiles: view and reply to reviews, publish posts and photos to one or many locations,
        set up auto-replies, manage keywords, track a profile score and work with your team. Features depend on your plan.
      </p>

      <h2>2. Accounts and teams</h2>
      <ul>
        <li>You must give accurate information and keep your password secure. You are responsible for activity in your workspace.</li>
        <li>Workspace owners and admins decide who is invited, their roles and which locations they can access.</li>
        <li>You must be authorised by the business to manage each Google Business Profile you connect.</li>
      </ul>

      <h2>3. Google</h2>
      <p>
        The Service uses Google APIs. Your use of Google Business Profile remains subject to Google&apos;s own terms and policies, including
        its content policies for reviews, replies and posts. Google may change or limit its APIs, which can affect features. We are not
        responsible for decisions Google makes about your profiles.
      </p>

      <h2>4. Your content and AI replies</h2>
      <p>
        You keep ownership of your content. You give us the rights needed to store it and publish it to Google on your instructions. Replies
        and suggestions written by AI are drafts generated automatically; you choose whether they need approval or are sent automatically,
        and you are responsible for what is published from your workspace.
      </p>

      <h2>5. Acceptable use</h2>
      <p>You agree not to use the Service to:</p>
      <ul>
        <li>post fake, misleading, unlawful, hateful or infringing content, or manipulate reviews;</li>
        <li>offer incentives for reviews or otherwise break Google&apos;s policies;</li>
        <li>access profiles you are not authorised to manage;</li>
        <li>interfere with, reverse engineer or overload the Service, or resell it without our written agreement.</li>
      </ul>

      <h2>6. Free trial, plans and billing</h2>
      <ul>
        <li>New workspaces get a 14-day free trial with no card required. At the end of the trial, paid features stop until you choose a plan.</li>
        <li>Paid plans are billed in advance, monthly or annually, based on the number of managed locations, in the currency shown at checkout. Taxes may apply.</li>
        <li>You can change your plan or number of locations at any time; changes apply from the next billing period unless stated otherwise.</li>
        <li>You can cancel at any time and keep access until the end of the paid period. Fees already paid are not refunded except where required by law.</li>
        <li>We may change prices with at least 30 days&apos; notice by email before your next renewal.</li>
      </ul>

      <h2>7. Availability and support</h2>
      <p>
        We work to keep the Service available and secure, but it is provided &quot;as is&quot; and may sometimes be interrupted for maintenance
        or reasons outside our control. Support is available at {mail}.
      </p>

      <h2>8. Privacy</h2>
      <p>Our <a href="/privacy">privacy policy</a> explains how we handle personal information and Google user data.</p>

      <h2>9. Limitation of liability</h2>
      <p>
        To the extent allowed by law, OctaPlaces is not liable for indirect, incidental or consequential losses, such as lost profits, lost
        data or reputational harm, and our total liability for any claim is limited to the fees you paid us in the 12 months before the
        claim. Nothing in these terms limits liability that cannot be limited by law.
      </p>

      <h2>10. Suspension and termination</h2>
      <p>
        You may close your workspace at any time. We may suspend or close accounts that break these terms or put the Service, other
        customers or Google&apos;s platform at risk. After closure, data is deleted as described in the privacy policy.
      </p>

      <h2>11. Changes to these terms</h2>
      <p>
        We may update these terms. We will post the new version here and, for material changes, notify account owners by email before
        they take effect. Continuing to use the Service means you accept the updated terms.
      </p>

      <h2>12. Contact</h2>
      <p>Questions about these terms: {mail}</p>
    </LegalPage>
  );
}

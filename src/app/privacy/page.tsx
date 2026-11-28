import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { SUPPORT_EMAIL } from "@/components/SiteFooter";

export const metadata: Metadata = { title: "Privacy policy | OctaPlaces" };

export default function PrivacyPage() {
  const mail = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
  return (
    <LegalPage titleKey="privacy">
      <p>
        OctaPlaces (&quot;OctaPlaces&quot;, &quot;we&quot;, &quot;us&quot;) provides software at octaplaces.com that helps businesses and
        agencies manage their Google Business Profiles. This policy explains what information we collect, how we use it, and the
        choices you have. It applies to our website and to the OctaPlaces application.
      </p>

      <h2>1. Information we collect</h2>
      <ul>
        <li><strong>Account information:</strong> your name, work email, company name, password (stored only as a salted hash), language, time zone and currency.</li>
        <li><strong>Team information:</strong> email addresses of people you invite, their roles and which locations they may access.</li>
        <li><strong>Google Business Profile data</strong> that you authorise us to access (see section 2).</li>
        <li><strong>Content you create</strong> in OctaPlaces, such as posts, photos or image links, reply templates, auto-reply rules and keywords.</li>
        <li><strong>Billing information:</strong> your plan, number of locations and billing contact. Card details are handled by our payment provider and are not stored by us.</li>
        <li><strong>Tracked-link clicks:</strong> when someone opens a short link or QR code you created in OctaPlaces, we record the time, the approximate city, region and country (from network headers, not GPS), the device type, operating system, browser and referring website. We do not store the visitor&apos;s IP address and we do not identify the person who clicked.</li>
        <li><strong>Technical information:</strong> log data such as IP address, browser type and pages visited, and an audit log of actions taken in your workspace.</li>
      </ul>

      <h2>2. Google user data</h2>
      <p>
        When you click &quot;Connect Google account&quot;, you sign in with Google and grant OctaPlaces the
        <code> https://www.googleapis.com/auth/business.manage</code> permission. With it we access, for the Business Profiles you own or manage:
        account and location details (name, address, phone, website, categories, regular and holiday hours, description, booking link,
        verification status), customer reviews and your replies, photos and media, and local posts. Through the Business Profile Performance
        API we also read daily totals for each location (for example views on Search and Maps, calls, direction requests, website clicks,
        bookings) and the monthly search terms people used to find it. These are counts supplied by Google, not information about individual people.
      </p>
      <p>We use this data only to provide the features you use in OctaPlaces:</p>
      <ul>
        <li>showing your locations, reviews and profile details in your dashboard;</li>
        <li>showing performance reports and search terms for your locations, and exporting them when you ask;</li>
        <li>saving the profile changes you make (such as name, categories, address, service areas, hours, attributes, services, menus, photos and booking links) to Google;</li>
        <li>helping you verify new or unverified branches with Google, and showing Google&apos;s verification status;</li>
        <li>publishing the replies, posts and photos you or your team create or approve, to the locations you choose;</li>
        <li>sending replies automatically when you switch on an auto-reply rule;</li>
        <li>calculating your profile score and alerting you to changes on your profiles;</li>
        <li>sending you the notifications you have chosen.</li>
      </ul>
      <p>
        OctaPlaces&apos; use and transfer of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>,
        including the Limited Use requirements. In particular, we do not sell Google user data, we do not use it for advertising,
        we do not use it to build profiles of individuals unrelated to the service, and we do not use it to train general-purpose
        artificial intelligence models. People at OctaPlaces do not read your Google data except with your explicit permission,
        for security purposes, to comply with law, or when the data is aggregated and anonymised for internal operations.
      </p>
      <p>
        Google refresh tokens are encrypted at rest (AES-256-GCM). You can disconnect at any time inside OctaPlaces, or revoke access at{" "}
        <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>.
      </p>

      <h2>3. AI features</h2>
      <p>
        If you use AI features (review classification, reply drafts, keyword suggestions), the text of the relevant review or business
        details is sent to our AI provider, Anthropic, solely to produce that result for you. Under our agreement with Anthropic, this
        data is not used to train their models. You can use OctaPlaces with preset replies only and leave AI replies switched off.
      </p>

      <h2>4. How we share information</h2>
      <p>We do not sell personal information. We share it only with:</p>
      <ul>
        <li>service providers that host and run OctaPlaces for us (cloud hosting, database, email delivery, payments, AI processing), bound by confidentiality and data-protection terms;</li>
        <li>Google, when we send your replies, posts and photos to your Business Profiles at your request;</li>
        <li>authorities, when required by law, or to protect the rights and safety of our users and OctaPlaces;</li>
        <li>a buyer or successor if OctaPlaces is involved in a merger or acquisition, under this same policy.</li>
      </ul>

      <h2>5. Retention and deletion</h2>
      <p>
        We keep your data while your account is active. If you disconnect Google, we stop syncing and delete the stored token straight
        away. If you close your workspace, or ask us to, we delete your workspace data, including stored Google data, within 30 days,
        except where we must keep limited records (such as invoices) by law. Backups are overwritten within a further 30 days.
      </p>

      <h2>6. Security</h2>
      <p>
        Data is sent over HTTPS, passwords are hashed, Google tokens are encrypted, and access within a workspace is limited by roles and
        location permissions. No system is perfectly secure, and we will notify affected customers of a breach as required by law.
      </p>

      <h2>7. Cookies</h2>
      <p>
        We use only essential cookies: one to keep you signed in, one for your selected workspace, one for your language, and a
        short-lived one that protects the Google sign-in. We do not use advertising cookies.
      </p>

      <h2>8. Your rights</h2>
      <p>
        Depending on where you live (for example under the GDPR, UK GDPR, CCPA or other local laws), you may have the right to access,
        correct, export or delete your personal information, and to object to or restrict certain processing. Contact us at {mail} and we
        will respond within 30 days. If your organisation invited you, we may refer your request to that organisation, which controls
        its workspace data.
      </p>

      <h2>9. International transfers</h2>
      <p>
        OctaPlaces serves customers worldwide, so your information may be processed in countries other than your own. Where required we
        rely on appropriate safeguards, such as standard contractual clauses.
      </p>

      <h2>10. Children</h2>
      <p>OctaPlaces is a business tool and is not intended for anyone under 16.</p>

      <h2>11. Changes</h2>
      <p>We will post updates on this page and change the date above. For significant changes we will notify account owners by email.</p>

      <h2>12. Contact</h2>
      <p>Questions about privacy: {mail}</p>
    </LegalPage>
  );
}

import React, { useEffect } from 'react';

export type LegalDoc = 'privacy' | 'terms';

const SITE = 'https://zephra.fixarestudio.com';

/**
 * Single contact point for both documents. Must be an address that actually
 * receives mail — the site's sending domain (zephra.fixarestudio.com) has no MX
 * record, so this deliberately sits on fixarestudio.com, which is on Cloudflare
 * Email Routing. Confirm a rule forwards it before you publish.
 */
const CONTACT = 'privacy@fixarestudio.com';

const UPDATED = '24 December 2026';

const META: Record<LegalDoc, { title: string; description: string; heading: string; eyebrow: string }> = {
  privacy: {
    eyebrow: 'Legal',
    heading: 'Privacy Policy',
    title: 'Privacy Policy — Zephra',
    description:
      'How Zephra, operated by Fixare Studio, handles your data: accounts, orders, Safepay payments, and the business records published on the platform.',
  },
  terms: {
    eyebrow: 'Legal',
    heading: 'Terms of Service',
    title: 'Terms of Service — Zephra',
    description:
      'The terms governing Zephra: lead-record licensing, outreach compliance, payment and refund rules, and acceptable use.',
  },
};

/* ------------------------------------------------------------------ shared */

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[15px] font-bold tracking-tight text-ink">{children}</h2>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[13px] font-semibold text-ink">{children}</h3>;
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="leading-relaxed text-mute">{children}</p>;
}

function Ul({ children }: { children: React.ReactNode }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 leading-relaxed text-mute marker:text-gold">
      {children}
    </ul>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return <section className="space-y-3">{children}</section>;
}

function Sub({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2">{children}</div>;
}

/** Inline link to the sibling document or the site root. */
function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} className="font-medium text-gold underline-offset-2 hover:underline">
      {children}
    </a>
  );
}

/* ----------------------------------------------------------------- privacy */

function PrivacyContent() {
  return (
    <div className="space-y-8">
      <P>
        This policy explains what information Zephra (&ldquo;Zephra&rdquo;, &ldquo;we&rdquo;,
        &ldquo;us&rdquo;) collects, why we collect it, and the choices you have. Zephra is
        operated by Fixare Studio.
      </P>

      <Section>
        <H2>1. Information we collect</H2>
        <Sub>
          <H3>Account information</H3>
          <P>
            Your email address, full name, and — if you choose to add them — company name and
            phone number. Your password is hashed and held by our authentication provider; we
            never see or store it in plain text.
          </P>
          <H3>Order and payment records</H3>
          <P>
            What you bought, how many records, the price in PKR, the order status, a payment
            reference, and the timestamps around purchase and delivery. We do not collect your
            card number, CVV, or bank credentials — those are entered on Safepay&rsquo;s hosted
            payment page and never reach us.
          </P>
          <H3>What you create in the product</H3>
          <P>
            Territory fences, alert subscriptions, and which leads you downloaded or exported.
            We keep these so your vault, alerts, and re-download history work as expected.
          </P>
          <H3>Technical data</H3>
          <P>
            Zephra runs no analytics, no advertising trackers, and sets no third-party cookies.
            Your session is kept in your browser&rsquo;s local storage. Our host records standard
            server logs — IP address, browser, time, and requested path — used for security,
            rate limiting, and abuse prevention.
          </P>
          <H3>Communications</H3>
          <P>If you email us, we keep that correspondence.</P>
        </Sub>
      </Section>

      <Section>
        <H2>2. How we use it</H2>
        <Ul>
          <li>Provide, maintain, and improve the Service.</li>
          <li>Process orders and deliver the records you paid for.</li>
          <li>
            Send transactional email: order receipts, territory alerts, password resets, and
            account notices.
          </li>
          <li>Detect and prevent fraud, abuse, and unauthorised access.</li>
          <li>Meet legal and accounting obligations.</li>
        </Ul>
        <P>We do not sell your personal information, and we do not use it for advertising.</P>
      </Section>

      <Section>
        <H2>3. Payments</H2>
        <P>
          Payments are handled by Safepay, our payment provider. Card and bank details are
          entered on Safepay&rsquo;s own page and are processed by Safepay and its banking
          partners. From a completed payment we receive only confirmation that it succeeded,
          the amount, and a transaction reference. Safepay&rsquo;s own privacy policy governs
          what it collects.
        </P>
      </Section>

      <Section>
        <H2>4. Business records published on Zephra</H2>
        <P>
          The Service publishes business contact records — the kind of information a business
          makes public so customers can find it: name, category, city, coordinates, postal
          address, phone number, email address, and public ratings. Browsing the map shows
          masked records; full contact details are unlocked only inside a paid order.
        </P>
        <P>
          These records describe businesses rather than Zephra users, but some contain personal
          data about individuals, such as a sole trader&rsquo;s name and phone number.
        </P>
        <P>
          If you are the subject of a record and want it corrected or removed, email us at{' '}
          {CONTACT} and we will act on it.
        </P>
        <P>
          How buyers may use purchased records is governed separately by our{' '}
          <A href="/terms">Terms of Service</A>.
        </P>
      </Section>

      <Section>
        <H2>5. Who we share it with</H2>
        <P>We share only what is necessary, with these categories of service provider:</P>
        <Ul>
          <li>
            <span className="font-semibold text-ink">Supabase</span> — account authentication,
            database, and serverless functions.
          </li>
          <li>
            <span className="font-semibold text-ink">Safepay</span> — payment processing.
          </li>
          <li>
            <span className="font-semibold text-ink">Cloudflare</span> — hosting, CDN, DNS, and
            email routing.
          </li>
          <li>
            <span className="font-semibold text-ink">Resend</span> — transactional email
            delivery.
          </li>
          <li>
            <span className="font-semibold text-ink">OpenStreetMap</span> — map tiles displayed
            in the explorer.
          </li>
        </Ul>
        <P>
          We may also disclose information if required by law, or to protect the rights,
          safety, and property of Zephra, our users, or the public.
        </P>
      </Section>

      <Section>
        <H2>6. Retention</H2>
        <Ul>
          <li>Account information is kept while your account is active.</li>
          <li>
            Order and accounting records are kept for as long as tax and commercial law
            requires.
          </li>
          <li>Server logs are kept for a short period and then deleted.</li>
        </Ul>
        <P>
          You can ask us to delete your account at any time. We will remove personal data we
          are not legally required to keep.
        </P>
      </Section>

      <Section>
        <H2>7. Your rights</H2>
        <P>
          Depending on where you live, you may have the right to access, correct, delete, or
          restrict our use of your personal data, to object to certain processing, and to
          receive a copy of it in a portable format.
        </P>
        <P>
          To exercise any of these, email {CONTACT}. We will respond within 30 days. We may ask
          you to verify your identity first.
        </P>
      </Section>

      <Section>
        <H2>8. International transfers</H2>
        <P>
          Our providers process data in several countries, including the United States. Where
          data crosses borders, we rely on the safeguards those providers offer.
        </P>
      </Section>

      <Section>
        <H2>9. Security</H2>
        <Ul>
          <li>All traffic is served over HTTPS.</li>
          <li>
            Database access is gated by row-level security, so one account cannot read another
            account&rsquo;s orders or records.
          </li>
          <li>Passwords are hashed, and server-side secrets never ship to the browser.</li>
          <li>We never store card numbers or bank credentials.</li>
        </Ul>
      </Section>

      <Section>
        <H2>10. Children</H2>
        <P>
          Zephra is a business tool and is not directed at anyone under 16. We do not
          knowingly collect personal data from children. If you believe a child has given us
          data, contact us and we will delete it.
        </P>
      </Section>

      <Section>
        <H2>11. Changes to this policy</H2>
        <P>
          We may update this policy from time to time. The date at the top shows when it last
          changed. Material changes will be announced on the site or by email. Continuing to
          use Zephra after a change means you accept it.
        </P>
      </Section>

      <Section>
        <H2>12. Contact</H2>
        <P>
          Questions about privacy, or a request to access or delete your data:{' '}
          <span className="font-medium text-ink">{CONTACT}</span>.
        </P>
        <P>
          Zephra is operated by Fixare Studio — <A href={`${SITE}/`}>{SITE.replace('https://', '')}</A>
        </P>
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------- terms */

function TermsContent() {
  return (
    <div className="space-y-8">
      <P>
        These Terms govern your use of Zephra, operated by Fixare Studio. By creating an
        account or placing an order you agree to them. If you do not agree, do not use the
        Service.
      </P>

      <Section>
        <H2>1. The service</H2>
        <P>
          Zephra is a geospatial lead-intelligence tool. It publishes business records on an
          interactive map, lets you draw territory fences, alerts you when a new record lands
          inside an area, and sells unlocked lead segments for download.
        </P>
      </Section>

      <Section>
        <H2>2. Accounts</H2>
        <Ul>
          <li>You must be at least 18 and able to enter a binding contract.</li>
          <li>
            Provide accurate information and keep it current. You are responsible for
            everything that happens under your account.
          </li>
          <li>Keep your credentials confidential and tell us at once if they are compromised.</li>
          <li>One person per account; do not share or resell access.</li>
        </Ul>
      </Section>

      <Section>
        <H2>3. Orders, pricing and payment</H2>
        <Ul>
          <li>
            Prices are shown in PKR before you pay and are confirmed at checkout. We may change
            pricing at any time; the price displayed when you place an order is the price you
            pay.
          </li>
          <li>Payment is collected by Safepay. We never see your card details.</li>
          <li>
            An order is an offer to buy. We may decline or cancel it — for example if the
            segment is unavailable or a pricing error is obvious — and will refund anything
            already captured.
          </li>
          <li>You are responsible for any taxes that apply to your purchase.</li>
        </Ul>
      </Section>

      <Section>
        <H2>4. Delivery</H2>
        <P>
          Once payment is confirmed, the records are unlocked in your vault and available to
          download and export. Delivery is digital and is treated as complete when the records
          appear in your account.
        </P>
      </Section>

      <Section>
        <H2>5. Refunds</H2>
        <P>
          <span className="font-semibold text-ink">
            We do not offer refunds once records have been delivered to your vault.
          </span>{' '}
          Digital lead data cannot be returned. If we fail to deliver what you paid for, or
          deliver materially fewer records than you ordered, we will refund that order in
          full. Refund requests should be sent to {CONTACT} with your order number.
        </P>
      </Section>

      <Section>
        <H2>6. Licence to purchased records</H2>
        <P>
          When you pay for a segment, we grant you a non-exclusive, non-transferable licence to
          use those records for your own internal business purposes — reaching prospective
          customers, populating your CRM, and building your sales pipeline.
        </P>
        <P>You must not:</P>
        <Ul>
          <li>Resell, redistribute, sublicense, or publish the records, in whole or in part.</li>
          <li>
            Make them available to anyone outside your organisation, including through a shared
            drive or public link.
          </li>
          <li>
            Upload them to a public dataset, or use them to build, train, or enrich a competing
            database or lead-generation product.
          </li>
          <li>
            Strip out or alter attribution, or represent the records as your own original
            collection.
          </li>
        </Ul>
        <P>
          You may keep them in your own CRM for as long as your licence under these Terms
          remains in force.
        </P>
      </Section>

      <Section>
        <H2>7. Your outreach compliance</H2>
        <P>
          How you contact the people in purchased records is entirely your responsibility. You
          must comply with every law that applies to your outreach, including Pakistan&rsquo;s
          Prevention of Electronic Crimes Act 2016 and PTA regulations, and — depending on where
          your recipients are — CAN-SPAM, the TCPA, CASL, the GDPR and ePrivacy rules.
        </P>
        <Ul>
          <li>Only contact people for whom you have a lawful basis to do so.</li>
          <li>
            Identify yourself honestly, and never use a deceptive subject line or sender name.
          </li>
          <li>Honour unsubscribe, opt-out, and do-not-call requests promptly.</li>
          <li>Keep your own suppression list and scrub it before every send.</li>
        </Ul>
        <P>
          We may suspend or close an account that generates complaints or appears to be used
          for unlawful messaging.
        </P>
      </Section>

      <Section>
        <H2>8. Acceptable use</H2>
        <P>You must not:</P>
        <Ul>
          <li>
            Access the Service by automated means — scraping, crawling, or bulk extraction —
            without our written permission.
          </li>
          <li>Probe, scan, or test the vulnerability of the Service or bypass its security.</li>
          <li>Interfere with the Service, overload it, or introduce malicious code.</li>
          <li>Use the Service for anything unlawful, fraudulent, or abusive.</li>
          <li>Resell, sublicense, or transfer your account.</li>
          <li>Impersonate Zephra or Fixare Studio, or misrepresent your affiliation with us.</li>
        </Ul>
      </Section>

      <Section>
        <H2>9. Accuracy of records</H2>
        <P>
          Records are compiled from third-party sources and enriched automatically. They may be
          incomplete, out of date, or inaccurate, and businesses change, close, and move. The
          Service and its records are provided &ldquo;as is&rdquo;, without any warranty of
          accuracy, completeness, or fitness for a particular purpose. Verify anything important
          before you rely on it.
        </P>
      </Section>

      <Section>
        <H2>10. Our intellectual property</H2>
        <P>
          The Zephra platform — its software, design, brand, map overlays, and documentation —
          belongs to Fixare Studio and is protected by intellectual-property law. We grant you
          a limited right to use the Service as intended; nothing here transfers ownership to
          you. Feedback you send may be used to improve the Service without obligation.
        </P>
      </Section>

      <Section>
        <H2>11. Third-party services</H2>
        <P>
          The Service relies on third parties, including Supabase (hosting and auth), Safepay
          (payments), Cloudflare (CDN and DNS), Resend (email), and OpenStreetMap (map tiles).
          Their own terms apply to their services, and we are not responsible for them.
        </P>
      </Section>

      <Section>
        <H2>12. Suspension and termination</H2>
        <P>
          You can stop using Zephra at any time. We may suspend or terminate your access if you
          breach these Terms, if we are required to by law, or to protect the Service or other
          users. Sections that by their nature should survive termination — including
          licences, disclaimers, liability limits, and governing law — survive it.
        </P>
      </Section>

      <Section>
        <H2>13. Disclaimers</H2>
        <P>
          To the maximum extent permitted by law, the Service is provided &ldquo;as is&rdquo;
          and &ldquo;as available&rdquo;, without warranties of any kind, whether express or
          implied, including merchantability, fitness for a particular purpose, and
          non-infringement. We do not warrant that the Service will be uninterrupted, error-free,
          or that any record will be accurate or generate a result.
        </P>
      </Section>

      <Section>
        <H2>14. Limitation of liability</H2>
        <P>
          To the maximum extent permitted by law, Fixare Studio will not be liable for any
          indirect, incidental, special, consequential, or punitive damages, or for lost
          profits, data, or goodwill, arising out of your use of the Service or of any record.
          Our total liability for any claim is limited to the amount you paid us in the 12
          months before the claim arose. Some places do not allow certain limitations, so some
          of these may not apply to you.
        </P>
      </Section>

      <Section>
        <H2>15. Indemnity</H2>
        <P>
          You agree to defend and hold harmless Fixare Studio against any claim, damage, or
          expense arising from your use of the records, your outreach, or your breach of these
          Terms.
        </P>
      </Section>

      <Section>
        <H2>16. Governing law</H2>
        <P>
          These Terms are governed by the laws of the Islamic Republic of Pakistan, without
          regard to conflict-of-law rules. The courts at Karachi, Sindh have exclusive
          jurisdiction over any dispute arising from them.
        </P>
      </Section>

      <Section>
        <H2>17. Changes</H2>
        <P>
          We may update these Terms. The date at the top shows when they last changed. Material
          changes will be announced on the site or by email. Continuing to use Zephra after a
          change means you accept it.
        </P>
      </Section>

      <Section>
        <H2>18. Contact</H2>
        <P>
          Questions about these Terms: <span className="font-medium text-ink">{CONTACT}</span>.
        </P>
        <P>
          Zephra is operated by Fixare Studio — <A href={`${SITE}/`}>{SITE.replace('https://', '')}</A>
        </P>
      </Section>
    </div>
  );
}

/* -------------------------------------------------------------------- page */

export const LegalPage: React.FC<{ doc: LegalDoc }> = ({ doc }) => {
  const meta = META[doc];
  const url = `${SITE}/${doc}`;

  /**
   * index.html ships one static <title>/description/canonical for the landing
   * page, so these documents swap them on mount and put the originals back on
   * unmount — otherwise a client-side trip back to the overview would keep
   * advertising the wrong page.
   */
  useEffect(() => {
    const read = (sel: string, attr: string) => {
      const el = document.querySelector(sel);
      return el ? { el, prev: el.getAttribute(attr) } : null;
    };

    const desc = read('meta[name="description"]', 'content');
    const canon = read('link[rel="canonical"]', 'href');
    const ogTitle = read('meta[property="og:title"]', 'content');
    const ogDesc = read('meta[property="og:description"]', 'content');
    const ogUrl = read('meta[property="og:url"]', 'content');
    const prevTitle = document.title;

    document.title = meta.title;
    desc?.el.setAttribute('content', meta.description);
    canon?.el.setAttribute('href', url);
    ogTitle?.el.setAttribute('content', meta.title);
    ogDesc?.el.setAttribute('content', meta.description);
    ogUrl?.el.setAttribute('href', url);
    ogUrl?.el.setAttribute('content', url);

    return () => {
      document.title = prevTitle;
      if (desc?.prev !== null && desc) desc.el.setAttribute('content', desc.prev);
      if (canon?.prev !== null && canon) canon.el.setAttribute('href', canon.prev);
      if (ogTitle?.prev !== null && ogTitle) ogTitle.el.setAttribute('content', ogTitle.prev);
      if (ogDesc?.prev !== null && ogDesc) ogDesc.el.setAttribute('content', ogDesc.prev);
      if (ogUrl?.prev !== null && ogUrl) {
        ogUrl.el.setAttribute('href', ogUrl.prev);
        ogUrl.el.setAttribute('content', ogUrl.prev);
      }
    };
  }, [doc, meta, url]);

  const other: LegalDoc = doc === 'privacy' ? 'terms' : 'privacy';
  const otherLabel = doc === 'privacy' ? 'Terms of Service' : 'Privacy Policy';

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
      <header className="space-y-3 border-b border-line pb-6">
        <span className="label">{meta.eyebrow}</span>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          {meta.heading}
        </h1>
        <p className="text-xs text-dim">
          Last updated {UPDATED} · Zephra, operated by Fixare Studio
        </p>
      </header>

      <div className="space-y-8 pt-8">
        {doc === 'privacy' ? <PrivacyContent /> : <TermsContent />}
      </div>

      <footer className="mt-12 space-y-4 border-t border-line pt-6 text-sm">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <a href={`/${other}`} className="font-medium text-gold hover:underline">
            {otherLabel}
          </a>
          <a href="/" className="text-mute transition-colors hover:text-gold">
            Back to home
          </a>
          <a href="/explorer" className="text-mute transition-colors hover:text-gold">
            Explorer
          </a>
        </div>
        <p className="text-[11px] leading-relaxed text-dim">
          These documents are provided for transparency about how Zephra works. They are not
          legal advice; get them reviewed by a qualified lawyer before you rely on them
          commercially.
        </p>
      </footer>
    </div>
  );
};

export default LegalPage;

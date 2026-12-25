import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  CreditCard,
  Lock,
  MapPin,
  MousePointerClick,
  Pencil,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
// Served from public/ — referenced by URL rather than bundled.
const heroVisual = '/world.svg';
import { fetchMapStats } from '@/lib/api';
import { useInView } from '@/lib/useInView';
import { cn } from '@/lib/cn';

interface LandingPageProps {
  onOpenExplorer: () => void;
  onOpenAuth: () => void;
  onOpenSignup: () => void;
}

/* -------------------------------------------------------------------------- */

function Section({
  children,
  className,
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  const [ref, inView] = useInView<HTMLElement>();
  return (
    <section
      id={id}
      ref={ref}
      className={cn('reveal', inView && 'in', className)}
      style={{ '--d': '60ms' } as React.CSSProperties}
    >
      {children}
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-3 block text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */

const STEPS = [
  {
    icon: <MousePointerClick className="h-5 w-5" />,
    title: 'Pick your area',
    body: 'Draw a fence around the neighborhood or city you serve on the map.',
  },
  {
    icon: <CreditCard className="h-5 w-5" />,
    title: 'Order the leads',
    body: 'See how many businesses are in your area, pick how many you want, and checkout.',
  },
  {
    icon: <Bell className="h-5 w-5" />,
    title: 'Get alerted',
    body: 'We email you the moment a new business opens inside your area.',
  },
];

const FEATURES = [
  {
    icon: <Pencil className="h-5 w-5" />,
    title: 'Draw any area',
    body: 'Save a territory fence around the neighborhood or city you serve. We match every new business against it.',
    span: 'md:col-span-2',
    accent: true,
  },
  {
    icon: <Bell className="h-5 w-5" />,
    title: 'Instant email alerts',
    body: 'The moment a new business appears inside your fence, we email you. Never miss a new lead.',
    span: 'md:col-span-1',
  },
  {
    icon: <Lock className="h-5 w-5" />,
    title: 'Contacts unlock after purchase',
    body: 'Browse business names and locations for free. Full phone, email and address details unlock inside your paid order.',
    span: 'md:col-span-1',
  },
  {
    icon: <Zap className="h-5 w-5" />,
    title: '211,000+ businesses',
    body: 'Every business on the map is verified and ready to buy. Panning stays smooth at any zoom level.',
    span: 'md:col-span-2',
  },
];

const TIERS = [
  { label: 'Starter', range: '1 – 499 leads', price: 5, per: 'lead' },
  { label: 'Growth', range: '500 – 4,999 leads', price: 4, per: 'lead', best: true },
  { label: 'Scale', range: '5,000+ leads', price: 3, per: 'lead' },
];

/* Answers mirror the FAQPage structured data in index.html — keep them in sync. */
const FAQS: { q: string; a: string }[] = [
  {
    q: 'What is Zephra?',
    a: 'Zephra is a leads-as-a-service platform. It puts 211,000+ verified business records — names, categories and locations — on an interactive map so you can find every business in the area you cover, order their contact details and get alerted when new ones appear.',
  },
  {
    q: 'How do territory fences and alerts work?',
    a: 'Draw a fence around the area you serve and save it as your territory. We watch that shape for you: the moment a new business lands inside it, we email you.',
  },
  {
    q: 'What contact details do I get?',
    a: 'Full contact records — phone, email and address — unlock after purchase. Before that the map only shows masked data (business name and coordinates).',
  },
  {
    q: 'How much does it cost?',
    a: 'PKR 5 per lead for 1–499, PKR 4 for 500–4,999 and PKR 3 for 5,000+. The more you buy, the less each lead costs.',
  },
  {
    q: 'Which payment methods are supported?',
    a: 'Cards and bank transfer. Pay with any Visa or Mastercard, or send an instant Raast payment from any Pakistani bank, on our secure payment page — your payment details never touch Zephra. The order unlocks as soon as the payment is confirmed.',
  },
  {
    q: 'How is my data protected?',
    a: 'We never sell your personal information, and we do not use it for advertising. Contact details stay locked until you purchase, and your payment is handled by our payment provider on their own secure page.',
  },
];

/* -------------------------------------------------------------------------- */

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenExplorer,
  onOpenAuth,
  onOpenSignup,
}) => {
  const [stats, setStats] = useState<{ total: number; categories: number } | null>(null);
  const [heroRef, heroIn] = useInView<HTMLDivElement>({ threshold: 0.05 });

  useEffect(() => {
    let alive = true;
    void fetchMapStats().then((res) => {
      if (!alive || !res.data) return;
      setStats({
        total: Number(res.data.total_leads),
        categories: Number(res.data.category_count),
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  const totalLabel = stats ? stats.total.toLocaleString() : '211,000+';

  return (
    <div className="viewport-page overflow-x-hidden">
      {/* ================================================================= */}
      {/* HERO                                                              */}
      {/* ================================================================= */}
      <section className="relative overflow-hidden border-b border-line">
        {/* ambient glow */}
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full opacity-[0.55] blur-[110px]"
          style={{
            background:
              'radial-gradient(closest-side, rgba(217,155,56,.34), rgba(217,155,56,0))',
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
            maskImage: 'radial-gradient(ellipse 80% 60% at 50% 0%, #000 30%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 80% 60% at 50% 0%, #000 30%, transparent 100%)',
          }}
        />

        <div className="relative mx-auto max-w-[1600px] px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-24 lg:pt-24">
          <div
            ref={heroRef}
            className={cn(
              'grid items-center gap-10 lg:grid-cols-12 lg:gap-14',
              'reveal',
              heroIn && 'in',
            )}
          >
            {/* Copy ------------------------------------------------------- */}
            <div className="lg:col-span-6 xl:col-span-6">
              <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-1.5 text-[11px] font-semibold text-gold">
                <Sparkles className="h-3.5 w-3.5" />
                Zephra · Leads as a service
              </span>

              <h1 className="mt-5 text-[2.15rem] font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.4rem]">
                Find every business in your area.
              </h1>

              <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-mute sm:text-base">
                Explore <span className="font-semibold text-ink">{totalLabel}</span> verified
                business records on a live map. Draw a fence around the area you cover and Zephra
                emails you the moment a new business lands inside it.
              </p>

              {/* CTAs */}
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button onClick={onOpenExplorer} className="btn btn-lg btn-primary">
                  <MapPin className="h-4 w-4" />
                  Open the map
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button onClick={onOpenSignup} className="btn btn-lg btn-ghost">
                  Create free account
                </button>
              </div>

              <p className="mt-3 text-xs text-dim">
                No card required to explore ·{' '}
                <button
                  onClick={onOpenAuth}
                  className="text-mute underline decoration-line2 underline-offset-4 transition-colors hover:text-gold"
                >
                  I already have an account
                </button>
              </p>

              {/* Trust row */}
              <ul className="mt-8 grid gap-2.5 border-t border-line pt-6 text-xs text-mute sm:grid-cols-2">
                {[
                  'Contact details locked until you pay',
                  'Simple per-lead pricing',
                  'Email alerts per territory',
                  'CSV export from your vault',
                ].map((t) => (
                  <li key={t} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-gold" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Visual ---------------------------------------------------- */}
            <div className="lg:col-span-6 xl:col-span-6">
              <div className="relative">
                <div className="card overflow-hidden p-2">
                  <div className="relative overflow-hidden rounded-xl">
                    <img
                      src={heroVisual}
                      alt="World map of indexed business leads"
                      className="block w-full select-none"
                      loading="eager"
                      decoding="async"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/70 via-transparent to-transparent" />

                    {/* floating chips */}
                    <div className="absolute left-3 top-3 flex flex-wrap gap-2 sm:left-4 sm:top-4">
                      <span className="badge badge-gold glass">Live index</span>
                    </div>

                    <div className="absolute inset-x-3 bottom-3 grid grid-cols-2 gap-2 sm:inset-x-4 sm:bottom-4">
                      <div className="glass rounded-xl border border-line p-2.5 sm:p-3">
                        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-gold">
                          <Bell className="h-3 w-3" /> Fence alert
                        </span>
                        <span className="mt-1 block text-[11px] font-semibold leading-snug text-ink">
                          New lead inside “Lahore North”
                        </span>
                      </div>
                      <div className="glass rounded-xl border border-line p-2.5 sm:p-3">
                        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-ok">
                          <Check className="h-3 w-3" /> Order fulfilled
                        </span>
                        <span className="mt-1 block text-[11px] font-semibold leading-snug text-ink">
                          Contacts unlocked to your vault
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* offset glow frame */}
                <div
                  aria-hidden
                  className="absolute -inset-3 -z-10 rounded-[26px] border border-gold/15"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* STATS STRIP                                                       */}
      {/* ================================================================= */}
      <Section className="border-b border-line bg-surface/40">
        <div className="mx-auto grid max-w-[1600px] grid-cols-2 gap-px overflow-hidden px-4 sm:px-6 lg:grid-cols-4 lg:px-8">
          {[
            { value: totalLabel, label: 'Verified leads indexed' },
            { value: stats ? stats.categories.toLocaleString() : '—', label: 'Business categories' },
            { value: '< 1s', label: 'Alert queue to inbox' },
            { value: '100%', label: 'Fulfilment verified server-side' },
          ].map((s, i) => (
            <div
              key={s.label}
              className={cn(
                'px-4 py-6 text-center sm:py-8',
                i % 2 === 1 && 'border-l border-line/70',
                i >= 2 && 'border-t border-line/70 lg:border-t-0',
                i === 2 && 'lg:border-l lg:border-line/70',
                i === 3 && 'lg:border-l lg:border-line/70',
              )}
            >
              <div className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                {s.value}
              </div>
              <div className="mt-1 text-[11px] uppercase tracking-[0.1em] text-mute sm:text-xs">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* ================================================================= */}
      {/* HOW IT WORKS                                                      */}
      {/* ================================================================= */}
      <Section className="border-b border-line">
        <div className="mx-auto max-w-[1600px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl lg:text-4xl">
              Three steps to buy local business leads.
            </h2>
          </div>

          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card card-hover relative p-6">
                <span className="absolute right-5 top-4 text-5xl font-extrabold text-line2/60">
                  {i + 1}
                </span>
                <span className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-gold">
                  {s.icon}
                </span>
                <h3 className="relative mt-4 text-base font-bold text-ink">{s.title}</h3>
                <p className="relative mt-2 text-sm leading-relaxed text-mute">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* FEATURES                                                          */}
      {/* ================================================================= */}
      <Section className="border-b border-line">
        <div className="mx-auto max-w-[1600px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <Eyebrow>Built for buying leads</Eyebrow>
              <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl lg:text-4xl">
                Everything you need to find and buy leads.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-mute">
              Verified business records, territory alerts and purchased contacts — all in one place.
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className={cn(
                  'card card-hover relative overflow-hidden p-6',
                  f.span,
                  f.accent && 'border-gold/25',
                )}
              >
                {f.accent && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full blur-3xl"
                    style={{ background: 'rgba(217,155,56,.18)' }}
                  />
                )}
                <span
                  className={cn(
                    'relative flex h-11 w-11 items-center justify-center rounded-xl border',
                    f.accent
                      ? 'border-gold/40 bg-gold/15 text-gold'
                      : 'border-line bg-obsidian text-mute',
                  )}
                >
                  {f.icon}
                </span>
                <h3 className="relative mt-4 text-base font-bold text-ink">{f.title}</h3>
                <p className="relative mt-2 text-sm leading-relaxed text-mute">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* TRUST & SAFETY                                                    */}
      {/* ================================================================= */}
      <Section className="border-b border-line bg-surface/40">
        <div className="mx-auto grid max-w-[1600px] items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-24">
          <div>
            <Eyebrow>Trust & safety</Eyebrow>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl lg:text-4xl">
              Your information is protected.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-mute sm:text-[15px]">
              We never sell your personal information, and we do not use it for advertising.
              Contact details stay locked until you purchase, and your payment is handled by
              our payment provider on their own secure page.
            </p>

            <ul className="mt-6 space-y-3">
              {[
                'Contact details stay locked until you pay',
                'Payments are processed by our payment provider — never by us',
                'Your order history is private to your account only',
                'You can ask to delete your account at any time',
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5 text-sm text-ink">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span className="text-mute">{t}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* trust panel */}
          <div className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <span className="h-2.5 w-2.5 rounded-full bg-ok/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-ok/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-ok/70" />
              <span className="ml-2 text-[11px] text-dim">Secure checkout · Safepay</span>
            </div>
            <div className="px-4 py-4 text-[12px] leading-relaxed sm:text-[13px]">
              <p className="text-mute">
                Card and bank details are entered on our payment provider&rsquo;s own page and
                never reach Zephra servers. From a completed payment we receive only confirmation
                that it succeeded, the amount, and a transaction reference.
              </p>
            </div>
            <div className="flex items-center gap-2 border-t border-line px-4 py-3 text-[11px] text-mute">
              <Lock className="h-3.5 w-3.5 text-gold" />
              <span>Phone, email and address are never shown until you purchase.</span>
            </div>
          </div>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* PRICING                                                           */}
      {/* ================================================================= */}
      <Section className="border-b border-line">
        <div className="mx-auto max-w-[1600px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <Eyebrow>Pricing</Eyebrow>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl lg:text-4xl">
              The bigger the batch, the cheaper the lead.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-mute">
              Simple per-lead pricing. The more you buy, the less each lead costs.
            </p>
          </div>

          <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-3">
            {TIERS.map((t) => (
              <div
                key={t.label}
                className={cn(
                  'card card-hover relative p-6 text-center',
                  t.best && 'border-gold/40 shadow-glow',
                )}
              >
                {t.best && (
                  <span className="badge badge-gold absolute -top-2.5 left-1/2 -translate-x-1/2">
                    Most popular
                  </span>
                )}
                <h3 className="text-sm font-bold uppercase tracking-wider text-mute">{t.label}</h3>
                <div className="mt-4 flex items-baseline justify-center gap-1">
                  <span className="text-4xl font-extrabold tracking-tight text-ink">
                    {t.price}
                  </span>
                  <span className="text-sm font-semibold text-mute">PKR</span>
                  <span className="text-sm text-dim">/{t.per}</span>
                </div>
                <p className="mt-2 text-xs text-mute">{t.range}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* FAQ                                                               */}
      {/* ================================================================= */}
      <Section className="border-b border-line bg-surface/40">
        <div className="mx-auto max-w-[1600px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <Eyebrow>FAQ</Eyebrow>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl lg:text-4xl">
              Questions teams ask before their first order.
            </h2>
          </div>

          <dl className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-2">
            {FAQS.map((f) => (
              <div key={f.q} className="border-t border-line pt-6">
                <h3 className="text-base font-bold text-ink">{f.q}</h3>
                <dd className="mt-2 text-sm leading-relaxed text-mute">{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* CTA                                                               */}
      {/* ================================================================= */}
      <Section>
        <div className="mx-auto max-w-[1600px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="card relative overflow-hidden p-8 sm:p-12">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl"
              style={{ background: 'rgba(217,155,56,.2)' }}
            />
            <div className="relative flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
              <div className="max-w-xl">
                <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                  Find your first leads in under a minute.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-mute">
                  Open the explorer, draw a fence around your area on the map, and see how many
                  businesses are waiting for you.
                </p>
              </div>
              <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row">
                <button onClick={onOpenExplorer} className="btn btn-lg btn-primary">
                  <MapPin className="h-4 w-4" />
                  Open the map
                </button>
                <button onClick={onOpenSignup} className="btn btn-lg btn-ghost">
                  Sign up free
                </button>
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* FOOTER                                                            */}
      {/* ================================================================= */}
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <img src="/zephra-tile.png" alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
            <span className="text-xs text-mute">
              © {new Date().getFullYear()} Zephra — Geospatial lead intelligence
            </span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-dim">
            <button onClick={onOpenExplorer} className="transition-colors hover:text-gold">
              Explorer
            </button>
            <button onClick={onOpenSignup} className="transition-colors hover:text-gold">
              Create account
            </button>
            <button onClick={onOpenAuth} className="transition-colors hover:text-gold">
              Sign in
            </button>
            <a href="/privacy" className="transition-colors hover:text-gold">
              Privacy
            </a>
            <a href="/terms" className="transition-colors hover:text-gold">
              Terms
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;

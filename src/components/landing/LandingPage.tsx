import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  CreditCard,
  Database,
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
    <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
      {children}
    </span>
  );
}

/* -------------------------------------------------------------------------- */

const STEPS = [
  {
    icon: <MousePointerClick className="h-5 w-5" />,
    title: 'Draw your area',
    body: 'Pan the map, pick a category and drop fence posts around the territory you actually cover.',
  },
  {
    icon: <CreditCard className="h-5 w-5" />,
    title: 'Order the leads',
    body: 'See exactly how many leads sit in view. Price and availability are quoted by the server, never the browser.',
  },
  {
    icon: <Bell className="h-5 w-5" />,
    title: 'Get alerted forever',
    body: 'Every new lead inside your fence triggers an email to you — automatically, the moment it lands.',
  },
];

const FEATURES = [
  {
    icon: <Pencil className="h-5 w-5" />,
    title: 'Digital territory fences',
    body: 'Draw any polygon on the map. It is stored as a real PostGIS geography, so point-in-polygon matching happens in the database — not in your browser.',
    span: 'md:col-span-2',
  },
  {
    icon: <Bell className="h-5 w-5" />,
    title: 'Instant email alerts',
    body: 'A database trigger matches every incoming lead against your active fences and queues an alert. A batched Edge Function delivers it through Resend.',
    span: 'md:col-span-1',
  },
  {
    icon: <Lock className="h-5 w-5" />,
    title: 'Contacts stay masked',
    body: 'The public API can only ever return names, ratings and coordinates. Phones, emails and addresses are unlocked into your private vault after payment.',
    span: 'md:col-span-1',
  },
  {
    icon: <Zap className="h-5 w-5" />,
    title: 'Clustered at 211k+',
    body: 'Viewport queries are bounded by a spatial index and rendered through Supercluster, so panning stays smooth at any zoom level.',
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
    a: 'Zephra is a geospatial lead intelligence platform. It puts 211,000+ verified business records — names, categories and locations — on an interactive map so you can find every business in the area you cover, order their contact details and get alerted when new ones appear.',
  },
  {
    q: 'How do territory fences and alerts work?',
    a: 'Drop a few posts on the map to draw a polygon around the area you serve and save it as a fence. The database watches that shape for you: the moment a new lead lands inside it, Zephra emails you. No refreshes, no polling, no cron on your side.',
  },
  {
    q: 'What contact details do I get?',
    a: 'Full contact records — phone, email and address — unlock after purchase. Before that the map only shows masked data (business name and coordinates), because the lead tables are fully revoked from public database roles.',
  },
  {
    q: 'How much does it cost?',
    a: 'PKR 5 per lead for 1–499, PKR 4 for 500–4,999 and PKR 3 for 5,000+. Tiers live in the database: whatever the browser sends, the server recomputes the price before the order is created.',
  },
  {
    q: 'Which payment methods are supported?',
    a: 'Cards and bank transfer. Pay with any Visa or Mastercard, or send an instant Raast payment from any Pakistani bank, on our secure payment page — your payment details never touch Zephra. The order unlocks as soon as the payment is confirmed.',
  },
  {
    q: 'How is my data protected?',
    a: 'Row Level Security is enabled on every table. The lead tables have no client access at all, orders are your rows only with prices rewritten by a trigger, and fulfilment runs exclusively through service-role Edge Functions.',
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
      <section className="border-b border-line/50">
        <div className="relative mx-auto max-w-[1400px] px-4 pb-20 pt-16 sm:px-6 sm:pt-20 lg:px-8 lg:pb-24 lg:pt-24">
          <div ref={heroRef} className={cn('reveal', heroIn && 'in')}>
            <span className="inline-flex items-center gap-2 rounded-full border border-gold/20 bg-gold/5 px-3 py-1.5 text-[10px] font-semibold text-gold">
              <Sparkles className="h-3 w-3" />
              Zephra · Geospatial lead intelligence
            </span>

            <h1 className="mt-4 text-[2rem] font-extrabold leading-[1.1] tracking-tight text-ink sm:text-[2.75rem] lg:text-[3.25rem]">
              Your territory,{' '}
              <span className="text-gold">watched in real time.</span>
            </h1>

            <p className="mt-5 max-w-lg text-[14px] leading-relaxed text-mute sm:text-base">
              Explore <span className="font-semibold text-ink">{totalLabel}</span> verified
              business records on a live map. Draw a fence around the area you cover and Zephra
              emails you the moment a new lead lands inside it — no refreshes, no polling.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button onClick={onOpenExplorer} className="btn btn-lg btn-primary w-full sm:w-auto">
                <MapPin className="h-4 w-4" />
                Open the map
                <ArrowRight className="h-4 w-4 ml-2" />
              </button>
              <button onClick={onOpenSignup} className="btn btn-lg btn-ghost w-full sm:w-auto">
                Create free account
              </button>
            </div>

            <div className="mt-8 flex items-center gap-4 text-xs text-mute sm:gap-6">
              <div className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 shrink-0 text-gold" />
                <span>Contact details locked until you pay</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-gold" />
                <span>Pricing computed server-side</span>
              </div>
            </div>
          </div>

          {/* Visual — right side, clean */}
          <div className="mt-12 sm:mt-0 lg:mt-0 flex justify-center">
            <div className="card overflow-hidden rounded-2xl border border-line/50 shadow-soft">
              <div className="relative overflow-hidden rounded-xl bg-surface2/50">
                <img
                  src={heroVisual}
                  alt="World map of indexed business leads"
                  className="block w-full select-none opacity-90"
                  loading="eager"
                  decoding="async"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-surface/80 via-transparent to-transparent" />
                <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                  <span className="badge badge-gold glass">Live index</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* HOW IT WORKS                                                      */}
      {/* ================================================================= */}
      <Section className="border-b border-line/50" id="how-it-works">
        <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl mb-12">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Three steps from a blank map to a live feed.
            </h2>
          </div>

          <ol className="grid gap-6 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card p-6 border border-line/50 hover:border-gold/50 transition-colors">
                <span className="absolute right-5 top-4 text-4xl font-extrabold text-line/50">
                  {i + 1}
                </span>
                <span className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-gold/20 bg-gold/5 text-gold">
                  {s.icon}
                </span>
                <h3 className="relative mt-5 text-base font-bold text-ink">{s.title}</h3>
                <p className="relative mt-2.5 text-sm leading-relaxed text-mute">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* FEATURES                                                          */}
      {/* ================================================================= */}
      <Section className="border-b border-line/50 bg-surface/30" id="features">
        <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end mb-12">
            <div className="max-w-2xl">
              <Eyebrow>Built for speed and safety</Eyebrow>
              <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                Everything made real.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-mute">
              Orders, payments, fulfilment and alerts all run through the database — the
              browser never decides a price or a permission.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className={cn(
                  'card p-5 border border-line/50',
                  f.span,
                )}
              >
                <span
                  className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-line/50 bg-surface/50 text-mute"
                >
                  {f.icon}
                </span>
                <h3 className="mt-4 text-sm font-bold text-ink">{f.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-mute">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* SECURITY                                                          */}
      {/* ================================================================= */}
      <Section className="border-b border-line/50" id="security">
        <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-2 lg:items-start">
            <div>
              <Eyebrow>Security model</Eyebrow>
              <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                The anon key can’t read a single phone number.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-mute">
                Row Level Security is enabled on every table, and the lead tables are fully
                revoked from public roles. What’s left are masked, read-only functions that
                return names and coordinates — never contact details.
              </p>
              <ul className="mt-6 space-y-3">
                {[
                  'Leads & contacts: no client access at all',
                  'Orders: your rows only, insert-only, price rewritten by trigger',
                  'Fulfilment: callable only with the service-role key',
                ].map((t) => (
                  <li key={t} className="flex items-start gap-2.5 text-sm text-ink">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
                    <span className="text-mute">{t}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card overflow-hidden rounded-xl border border-line/50 shadow-soft">
              <div className="flex items-center gap-2 border-b border-line/50 px-4 py-3">
                <span className="h-2.5 w-2.5 rounded-full bg-bad/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-warn/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-ok/70" />
                <span className="ml-2 text-[10px] text-dim">anon key → /rest/v1/leads</span>
              </div>
              <pre className="overflow-x-auto px-4 py-4 text-[11px] leading-relaxed sm:text-[12px]">
                <code>
                  <span className="text-mute">{'GET /rest/v1/leads?select=*\n'}</span>
                  <span className="text-bad">{'HTTP/1.1 401 Unauthorized\n\n'}</span>
                  <span className="text-mute">{'→ public.get_leads_in_bounds(...)\n'}</span>
                  <span className="text-ok">{'HTTP/1.1 200 OK\n'}</span>
                  <span className="text-dim">{'  [ id, name, rating, latitude, … ]'}</span>
                </code>
              </pre>
              <div className="flex items-center gap-2 border-t border-line/50 px-4 py-3 text-[10px] text-mute">
                <Database className="h-3 w-3 text-gold" />
                <span>Phone, email and address are never in the payload.</span>
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* ================================================================= */}
      {/* PRICING                                                           */}
      {/* ================================================================= */}
      <Section className="border-b border-line/50 bg-surface/30" id="pricing">
        <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-2xl text-center mb-12">
            <Eyebrow>Pricing</Eyebrow>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              The bigger the batch, the cheaper the lead.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-mute">
              Tiers live in the database. Whatever the browser sends, the server recomputes the
              price before the order is created.
            </p>
          </div>

          <div className="grid max-w-[960px] mx-auto gap-4 sm:grid-cols-3">
            {TIERS.map((t) => (
              <div
                key={t.label}
                className={cn(
                  'card p-6 text-center border border-line/50',
                  t.best
                    ? 'border-gold/50 bg-surface shadow-glow relative'
                    : 'hover:border-gold/30 transition-colors',
                )}
              >
                {t.best && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 badge badge-gold text-[10px]">
                    Most popular
                  </span>
                )}
                <h3 className="text-sm font-bold uppercase tracking-wider text-mute">
                  {t.label}
                </h3>
                <div className="mt-4 flex items-baseline justify-center gap-1">
                  <span className="text-3xl font-extrabold tracking-tight text-ink">{t.price}</span>
                  <span className="text-sm font-semibold text-mute">PKR</span>
                  <span className="text-xs text-dim">/{t.per}</span>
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
      <Section className="border-b border-line/50" id="faq">
        <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="max-w-2xl mb-12">
            <Eyebrow>FAQ</Eyebrow>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Questions teams ask before their first order.
            </h2>
          </div>

          <dl className="grid gap-x-10 gap-y-8 md:grid-cols-2">
            {FAQS.map((f) => (
              <div key={f.q} className="border-t border-line/50 pt-6">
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
      <Section className="border-b border-line/50">
        <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="card relative overflow-hidden p-8 sm:p-12 rounded-2xl border border-gold/20 shadow-soft">
            <div className="relative flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
              <div className="max-w-xl">
                <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                  Draw your first fence in under a minute.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-mute">
                  Open the explorer, drop a few posts on the map and save it. From then on, the
                  database watches that shape for you.
                </p>
              </div>
              <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row">
                <button onClick={onOpenExplorer} className="btn btn-lg btn-primary w-full sm:w-auto">
                  <MapPin className="h-4 w-4" />
                  Open the map
                </button>
                <button onClick={onOpenSignup} className="btn btn-lg btn-ghost w-full sm:w-auto">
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
      <footer className="border-t border-line/50">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <img src="/zephra-mark.png" alt="" width={24} height={24} className="h-6 w-6" />
            <span className="text-xs text-mute">
              © {new Date().getFullYear()} Zephra — Geospatial lead intelligence
            </span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-mute">
            <button onClick={onOpenExplorer} className="transition-colors hover:text-ink">
              Explorer
            </button>
            <button onClick={onOpenSignup} className="transition-colors hover:text-ink">
              Create account
            </button>
            <button onClick={onOpenAuth} className="transition-colors hover:text-ink">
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

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  TestTube,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { confirmPayment, createOrder, fetchPricingTiers } from '@/lib/api';
import type { Order, PricingTier } from '@/lib/database';
import { Modal } from '@/components/ui/Modal';
import { Spinner, ErrorBanner, Stat } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';

export interface CheckoutInput {
  leadCount: number;
  category: string;
  polygon?: any;
}

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  input: CheckoutInput | null;
  /** Called after the order is fulfilled so the dashboard can refresh. */
  onOrderComplete: (order: Order) => void;
}

type Step = 'review' | 'processing' | 'done';
type Method = 'test' | 'jazzcash' | 'stripe';

const USD_RATE = 280;

const METHODS: { id: Method; title: string; sub: string; icon: React.ReactNode }[] = [
  { id: 'test', title: 'Test', sub: 'No charge', icon: <TestTube className="h-4 w-4" /> },
  { id: 'jazzcash', title: 'JazzCash', sub: 'Pakistan', icon: <Smartphone className="h-4 w-4" /> },
  { id: 'stripe', title: 'Card', sub: 'Global', icon: <CreditCard className="h-4 w-4" /> },
];

function priceFor(count: number, tiers: PricingTier[]): number {
  if (tiers.length === 0) return count * 5;
  const sorted = [...tiers].sort((a, b) => b.min_leads - a.min_leads);
  const tier =
    sorted.find((t) => count >= t.min_leads && (t.max_leads == null || count <= t.max_leads)) ??
    sorted[sorted.length - 1];
  return count * Number(tier.price_pkr);
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  input,
  onOrderComplete,
}) => {
  const [step, setStep] = useState<Step>('review');
  const [paymentMethod, setPaymentMethod] = useState<Method>('test');
  const [mobileNumber, setMobileNumber] = useState('');
  const [tiers, setTiers] = useState<PricingTier[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<{ order: Order; delivered: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep('review');
    setError('');
    setStatus('');
    setResult(null);
    setPaymentMethod('test');
    setMobileNumber('');
    void (async () => {
      const res = await fetchPricingTiers();
      if (res.data) setTiers(res.data);
    })();
  }, [isOpen]);

  if (!isOpen || !input) return null;

  const pricePkr = priceFor(input.leadCount, tiers);
  const priceUsd = Math.round((pricePkr / USD_RATE) * 100) / 100;
  const tierLabel =
    tiers.find(
      (t) =>
        input.leadCount >= t.min_leads && (t.max_leads == null || input.leadCount <= t.max_leads),
    )?.label ?? 'Standard';

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (paymentMethod === 'jazzcash' && !/^\d{10,12}$/.test(mobileNumber.replace(/\s/g, ''))) {
      setError('Enter a valid JazzCash mobile number, e.g. 03001234567.');
      return;
    }

    setStep('processing');
    try {
      setStatus('Creating your order…');
      const created = await createOrder({
        lead_count: input.leadCount,
        category: input.category,
        polygon_geojson: input.polygon,
        payment_method: paymentMethod,
      });

      if (created.error || !created.data) {
        setError(created.error ?? 'Could not create the order.');
        setStep('review');
        setStatus('');
        return;
      }

      setStatus('Confirming payment…');
      const paid = await confirmPayment(created.data.order.id);

      if (paid.error || !paid.data) {
        setError(
          (paid.error ?? 'Payment failed.') +
            ' Your order was created but not fulfilled — you can retry from the vault.',
        );
        setStep('review');
        setStatus('');
        return;
      }

      const delivered = Number(paid.data.fulfillment?.delivered ?? paid.data.order.total_leads ?? 0);
      setResult({ order: paid.data.order, delivered });
      setStep('done');
      confetti({ particleCount: 90, spread: 65, origin: { y: 0.6 }, zIndex: 10000 });
    } catch (err: any) {
      setError(err?.message || 'Something went wrong. Please try again.');
      setStep('review');
    } finally {
      setStatus('');
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      busy={step === 'processing'}
      eyebrow={step === 'done' ? 'Order fulfilled' : 'Secure checkout'}
      title={step === 'done' ? 'Leads unlocked' : 'Review your lead order'}
      maxWidth="sm:max-w-lg"
      footer={
        step === 'done' ? (
          <button
            onClick={() => onOrderComplete(result!.order)}
            className="btn btn-primary btn-block btn-lg"
          >
            View my leads
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="submit"
            form="checkout-form"
            disabled={step === 'processing'}
            className="btn btn-primary btn-block btn-lg"
          >
            {step === 'processing' ? (
              <>
                <Spinner className="h-4 w-4" />
                <span>{status || 'Processing…'}</span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" />
                <span>Pay PKR {pricePkr.toLocaleString()} &amp; unlock leads</span>
              </>
            )}
          </button>
        )
      }
    >
      {step === 'done' && result ? (
        <div className="space-y-5">
          <div className="flex flex-col items-center gap-2.5 py-4 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full border border-ok/30 bg-ok/10 animate-scale-in">
              <CheckCircle2 className="h-8 w-8 text-ok" />
            </span>
            <h4 className="text-xl font-extrabold tracking-tight text-ink">
              {result.delivered.toLocaleString()} leads unlocked
            </h4>
            <p className="text-xs leading-relaxed text-mute">
              Order #{result.order.id} · Full contact details are now in your vault.
            </p>
          </div>

          <div className="inset-panel divide-y divide-line/70 px-4 py-1">
            <Stat label="Segment" value={input.category} />
            <Stat label="Delivered" value={`${result.delivered.toLocaleString()} records`} />
            <Stat
              label="Charged"
              value={`PKR ${Number(result.order.total_price_pkr).toLocaleString()}`}
            />
            <Stat label="Status" value={result.order.status} accent />
          </div>
        </div>
      ) : (
        <form id="checkout-form" onSubmit={handlePay} className="space-y-5">
          {/* Summary */}
          <div className="inset-panel space-y-2.5 px-4 py-3.5">
            <Stat label="Segment" value={input.category} />
            <Stat
              label="Lead volume"
              value={`${input.leadCount.toLocaleString()} records`}
              accent
            />
            {input.polygon && (
              <div className="flex items-center gap-1.5 border-t border-line pt-2.5 text-[11px] text-mute">
                <Lock className="h-3 w-3 text-gold" />
                <span>Filtered to your current map view</span>
              </div>
            )}
            <div className="flex items-end justify-between gap-3 border-t border-line pt-3">
              <div>
                <span className="block text-[11px] text-mute">Total price</span>
                <span className="text-[10px] uppercase tracking-wider text-dim">
                  {tierLabel} tier
                </span>
              </div>
              <div className="text-right">
                <span className="text-2xl font-extrabold tracking-tight text-ink">
                  PKR {pricePkr.toLocaleString()}
                </span>
                <span className="block text-[11px] text-mute">≈ ${priceUsd} USD</span>
              </div>
            </div>
          </div>

          {/* Payment method */}
          <div>
            <span className="label">Payment method</span>
            <div className="grid grid-cols-3 gap-2">
              {METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  aria-pressed={paymentMethod === m.id}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-xl border px-2 py-3 transition-all duration-200 ease-out active:scale-[.97]',
                    paymentMethod === m.id
                      ? 'border-gold bg-gold/10 text-ink shadow-glow'
                      : 'border-line bg-obsidian text-mute hover:border-line2 hover:text-ink',
                  )}
                >
                  <span className={paymentMethod === m.id ? 'text-gold' : 'text-dim'}>
                    {m.icon}
                  </span>
                  <span className="text-[11px] font-bold leading-none">{m.title}</span>
                  <span className="text-[9px] leading-none text-dim">{m.sub}</span>
                </button>
              ))}
            </div>
          </div>

          {paymentMethod === 'test' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-gold/30 bg-gold/10 px-3.5 py-3 text-[11px] leading-relaxed text-ink">
              <TestTube className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
              <span>
                Sandbox mode — the order is created and fulfilled without a real charge. Set{' '}
                <code className="font-semibold text-gold">PAYMENT_MODE=live</code> to require a
                gateway webhook instead.
              </span>
            </div>
          )}

          {paymentMethod === 'jazzcash' && (
            <div>
              <label className="label" htmlFor="jazzcash-number">
                JazzCash mobile number
              </label>
              <input
                id="jazzcash-number"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="03001234567"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className="field tabular-nums"
              />
            </div>
          )}

          {paymentMethod !== 'test' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-line bg-obsidian px-3.5 py-3 text-[11px] leading-relaxed text-mute">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
              <span>
                Gateway credentials aren’t configured yet, so this falls back to the sandbox
                fulfilment path.
              </span>
            </div>
          )}

          {error && <ErrorBanner message={error} />}

          <p className="text-center text-[10px] leading-relaxed text-dim">
            Pricing, availability and fulfilment are all verified server-side. Your card details
            are never sent to this app.
          </p>
        </form>
      )}
    </Modal>
  );
};

export default CheckoutModal;

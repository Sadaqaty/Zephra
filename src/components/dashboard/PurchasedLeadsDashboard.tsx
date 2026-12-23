import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { fetchOrderByTracker, fetchOrderLeads, fetchOrders, recordDownload } from '@/lib/api';
import type { Order, OrderLead } from '@/lib/database';
import { EmptyState, ErrorBanner, LeadCardSkeleton, Spinner } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';

interface DashboardProps {
  userEmail?: string;
  /** Bumped after a new order so this view reloads. */
  refreshToken?: number;
}

function statusBadge(status: string): string {
  switch (status) {
    case 'fulfilled':
    case 'delivered':
      return 'badge-ok';
    case 'pending_payment':
      return 'badge-warn';
    case 'payment_failed':
    case 'cancelled':
      return 'badge-bad';
    default:
      return 'badge-info';
  }
}

function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

const hasValue = (v?: string | null) => !!v && v !== 'N/A' && v.trim() !== '';

export const PurchasedLeadsDashboard: React.FC<DashboardProps> = ({
  userEmail,
  refreshToken = 0,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [leadsByOrder, setLeadsByOrder] = useState<Record<number, OrderLead[]>>({});
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState<{
    kind: 'ok' | 'warn' | 'bad';
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchOrders();
    setLoading(false);

    if (res.error) {
      setError(res.error);
      return;
    }
    setError('');
    const list = res.data ?? [];
    setOrders(list);

    if (list.length > 0) {
      setSelectedId((prev) => (prev === null || !list.some((o) => o.id === prev) ? list[0].id : prev));
    } else {
      setSelectedId(null);
      setLeadsByOrder({});
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  /**
   * Returning from the payment gateway lands here as
   * /vault?payment=…&order=…&code=….
   * Show the outcome once, then clean the query so a refresh doesn't repeat it.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('payment');
    if (!result) return;

    const order = params.get('order');
    const code = params.get('code');
    const where = order ? ` for order #${order}` : '';

    const notice =
      result === 'success'
        ? {
            kind: 'ok' as const,
            text: `Payment received${where}. Your leads are ready to download below.`,
          }
        : result === 'pending'
          ? {
              kind: 'warn' as const,
              text: `Your payment${where} is still being confirmed. It will appear here as soon as it clears.`,
            }
          : result === 'failed'
            ? {
                kind: 'bad' as const,
                text: `The payment${where} did not go through${
                  code ? ` (code ${code})` : ''
                }. No money was taken — you can start again from the explorer.`,
              }
            : {
                kind: 'bad' as const,
                text: `We could not confirm the payment result${where}. Check the order status below — if it shows as fulfilled, everything is fine.`,
              };

    setPaymentNotice(notice);
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  /**
   * The card checkout returns as /vault?tracker=… with no order id and no
   * result flag — Safepay only appends the tracker — so we resolve the order
   * ourselves. The webhook that fulfils the order usually lands a beat after
   * the browser does, so poll briefly before settling on "still confirming".
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tracker = params.get('tracker');
    // A gateway that reports an explicit result wins; don't double-report.
    if (!tracker || params.get('payment')) return;

    // Clean the query up-front so a refresh doesn't repeat the notice.
    window.history.replaceState({}, '', window.location.pathname);

    let alive = true;
    let attempt = 0;

    const settle = async () => {
      const res = await fetchOrderByTracker(tracker);
      if (!alive) return;

      const status = res.data?.status;
      const where = res.data ? ` for order #${res.data.id}` : '';

      if (status === 'fulfilled' || status === 'delivered') {
        setPaymentNotice({
          kind: 'ok',
          text: `Payment received${where}. Your leads are ready to download below.`,
        });
        return;
      }
      if (status === 'fulfillment_pending') {
        setPaymentNotice({
          kind: 'ok',
          text: `Payment received${where}. Your leads are being prepared and will appear below shortly.`,
        });
        return;
      }
      if (status === 'payment_failed' || status === 'cancelled') {
        setPaymentNotice({
          kind: 'bad',
          text: `The payment${where} did not go through. No money was taken — you can start again from the explorer.`,
        });
        return;
      }

      attempt += 1;
      if (attempt < 6) {
        window.setTimeout(() => void settle(), 2000);
        return;
      }
      setPaymentNotice({
        kind: 'warn',
        text: `Your payment${where} is still being confirmed. It will appear here as soon as it clears.`,
      });
    };

    void settle();
    return () => {
      alive = false;
    };
  }, []);

  // Load leads for the selected order
  useEffect(() => {
    if (selectedId === null) return;
    let alive = true;
    setLeadsLoading(true);
    void (async () => {
      const res = await fetchOrderLeads(selectedId);
      if (!alive) return;
      setLeadsLoading(false);
      if (res.data) {
        setLeadsByOrder((prev) => ({ ...prev, [selectedId]: res.data! }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [selectedId]);

  const selectedOrder = orders.find((o) => o.id === selectedId) ?? null;
  const activeLeads = selectedId ? (leadsByOrder[selectedId] ?? []) : [];

  const downloadCsv = async () => {
    if (!selectedOrder || activeLeads.length === 0) return;

    const headers = [
      'Name',
      'Category',
      'Phone',
      'Email',
      'Website',
      'Address',
      'City',
      'Country',
      'Rating',
      'Reviews',
      'Owner',
      'Key Contacts',
    ];

    const rows = activeLeads.map((l) =>
      [
        l.name,
        l.standard_category || l.main_category || l.category,
        l.phone,
        l.email,
        l.website,
        l.address,
        l.city,
        l.country,
        l.rating,
        l.reviews,
        l.owner_name,
        (l.contacts ?? [])
          .map((c) => [c.name, c.role, c.email, c.phone].filter(Boolean).join(' | '))
          .join(' ; '),
      ]
        .map(csvEscape)
        .join(','),
    );

    const csv = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csv));
    link.setAttribute('download', `Zephra_order_${selectedOrder.id}_leads.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    void recordDownload(selectedOrder.id);
  };

  return (
    <div className="viewport-page mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      {/* Header */}
      <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="space-y-2">
          <span className="badge badge-gold">
            <ShieldCheck className="h-3 w-3" /> Private vault
          </span>
          <h1 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
            Purchased leads
          </h1>
          <p className="text-xs text-mute">
            {userEmail ? (
              <>
                Signed in as <span className="font-medium text-ink">{userEmail}</span>
              </>
            ) : (
              'Unmasked contact details for your orders'
            )}
          </p>
        </div>

        <div className="flex gap-2.5">
          <button
            onClick={() => void load()}
            className="btn btn-ghost btn-sm"
            aria-label="Refresh orders"
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            onClick={downloadCsv}
            disabled={!selectedOrder || activeLeads.length === 0}
            className="btn btn-primary btn-sm"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-5">
          <ErrorBanner message={error} onRetry={() => void load()} />
        </div>
      )}

      {paymentNotice && (
        <div
          role="status"
          className={cn(
            'mt-5 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs',
            paymentNotice.kind === 'ok' && 'border-ok/30 bg-ok/10 text-ok',
            paymentNotice.kind === 'warn' && 'border-warn/30 bg-warn/10 text-warn',
            paymentNotice.kind === 'bad' && 'border-bad/30 bg-bad/10 text-bad',
          )}
        >
          {paymentNotice.kind === 'ok' ? (
            <CheckCircle2 className="mt-px h-4 w-4 shrink-0" />
          ) : paymentNotice.kind === 'warn' ? (
            <Clock className="mt-px h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-px h-4 w-4 shrink-0" />
          )}
          <span className="flex-1 leading-relaxed">{paymentNotice.text}</span>
          <button
            onClick={() => setPaymentNotice(null)}
            className="btn btn-xs btn-ghost shrink-0"
            aria-label="Dismiss payment notice"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Body */}
      <div className="mt-6">
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="card space-y-3 p-4">
                <div className="flex justify-between">
                  <LeadCardSkeleton />
                </div>
              </div>
            ))}
          </div>
        ) : orders.length === 0 ? (
          <EmptyState
            icon={<ShoppingBag className="h-6 w-6" />}
            title="No orders yet"
            description="Open the map explorer, pick a category and volume, then review your order. Unlocked contacts will appear here."
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Orders — horizontal snap rail on mobile, stacked list on desktop */}
            <div className="lg:col-span-4 xl:col-span-3">
              <h2 className="mb-3 px-1 text-[11px] font-bold uppercase tracking-[0.1em] text-mute">
                Orders ({orders.length})
              </h2>

              <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 no-scrollbar sm:-mx-6 sm:px-6 lg:mx-0 lg:block lg:space-y-2.5 lg:overflow-visible lg:px-0 lg:pb-0">
                {orders.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setSelectedId(o.id)}
                    aria-current={selectedId === o.id}
                    className={cn(
                      'w-[76vw] max-w-[320px] shrink-0 snap-start rounded-xl border p-4 text-left transition-all duration-200 ease-out active:scale-[.98] lg:w-full',
                      selectedId === o.id
                        ? 'border-gold bg-gold/[0.07] shadow-glow'
                        : 'border-line bg-surface hover:border-line2',
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-mute">Order #{o.id}</span>
                      <span className={cn('badge', statusBadge(o.status))}>
                        {o.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="text-base font-bold text-ink">
                      {(o.total_leads || 0).toLocaleString()}{' '}
                      <span className="text-xs font-medium text-mute">leads</span>
                    </div>

                    <div className="mt-1 truncate text-[11px] text-mute">
                      {o.filters_applied?.category || 'All Categories'}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2.5 text-[10px] text-mute">
                      <span className="flex items-center gap-1">
                        <CreditCard className="h-3 w-3" />
                        PKR {Number(o.total_price_pkr || 0).toLocaleString()}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(o.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Leads */}
            <div className="lg:col-span-8 xl:col-span-9">
              <div className="mb-3 flex items-center justify-between gap-3 px-1">
                <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-mute">
                  {leadsLoading ? (
                    <span className="flex items-center gap-2">
                      <Spinner className="h-3.5 w-3.5" /> Loading leads…
                    </span>
                  ) : (
                    `${activeLeads.length.toLocaleString()} unlocked lead${
                      activeLeads.length === 1 ? '' : 's'
                    }${selectedOrder ? ` · Order #${selectedOrder.id}` : ''}`
                  )}
                </h2>
                {!leadsLoading && activeLeads.length > 0 && (
                  <span className="badge badge-gold hidden sm:inline-flex">Contacts decrypted</span>
                )}
              </div>

              {!leadsLoading && activeLeads.length === 0 && (
                <EmptyState
                  icon={<Users className="h-6 w-6" />}
                  title="No lead records for this order"
                  description={
                    selectedOrder?.status === 'pending_payment'
                      ? 'This order is still awaiting payment.'
                      : 'Records will appear here once fulfilment completes.'
                  }
                />
              )}

              {leadsLoading && (
                <div className="space-y-3">
                  {[0, 1, 2].map((i) => (
                    <LeadCardSkeleton key={i} />
                  ))}
                </div>
              )}

              <div className="space-y-3">
                {activeLeads.map((lead, idx) => {
                  const contacts = (lead.contacts ?? []).filter(
                    (c) => hasValue(c.name) || hasValue(c.email) || hasValue(c.phone),
                  );

                  return (
                    <article
                      key={`${lead.place_id ?? idx}-${idx}`}
                      className="card card-hover p-4 sm:p-5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="badge badge-gold">
                            {lead.standard_category || lead.main_category || lead.category || 'Business'}
                          </span>
                          <h3 className="mt-2 flex items-center gap-2 text-sm font-bold text-ink sm:text-base">
                            <span className="truncate">{lead.name}</span>
                            {hasValue(lead.website) && (
                              <a
                                href={lead.website}
                                target="_blank"
                                rel="noreferrer noopener"
                                className="shrink-0 text-mute transition-colors hover:text-gold"
                                aria-label={`Open website for ${lead.name}`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </h3>
                          <p className="mt-1 flex items-start gap-1.5 text-[11px] leading-relaxed text-mute sm:text-xs">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dim" />
                            <span>
                              {hasValue(lead.address)
                                ? lead.address
                                : [lead.city, lead.country].filter(Boolean).join(', ') ||
                                  'Address on file'}
                            </span>
                          </p>
                        </div>

                        {(hasValue(lead.rating) || hasValue(lead.reviews)) && (
                          <div className="hidden shrink-0 text-right sm:block">
                            {hasValue(lead.rating) && (
                              <div className="text-sm font-bold text-warn">★ {lead.rating}</div>
                            )}
                            {hasValue(lead.reviews) && (
                              <div className="text-[10px] text-dim">{lead.reviews} reviews</div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Contact actions */}
                      <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-line pt-3.5 sm:grid-cols-2">
                        {hasValue(lead.phone) ? (
                          <a href={`tel:${lead.phone}`} className="btn btn-ghost justify-start">
                            <Phone className="h-3.5 w-3.5 text-gold" />
                            <span className="truncate">{lead.phone}</span>
                          </a>
                        ) : (
                          <div className="btn btn-ghost cursor-default justify-start opacity-60">
                            <Phone className="h-3.5 w-3.5" />
                            <span>No phone on file</span>
                          </div>
                        )}

                        {hasValue(lead.email) ? (
                          <a href={`mailto:${lead.email}`} className="btn btn-ghost justify-start">
                            <Mail className="h-3.5 w-3.5 text-info" />
                            <span className="truncate">{lead.email}</span>
                          </a>
                        ) : (
                          <div className="btn btn-ghost cursor-default justify-start opacity-60">
                            <Mail className="h-3.5 w-3.5" />
                            <span>No email on file</span>
                          </div>
                        )}
                      </div>

                      {contacts.length > 0 && (
                        <div className="mt-3.5 space-y-1.5 border-t border-line pt-3.5">
                          <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-mute">
                            Key people ({contacts.length})
                          </span>
                          <ul className="space-y-1.5">
                            {contacts.map((c, i) => (
                              <li
                                key={i}
                                className="inset-panel flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[11px]"
                              >
                                <span className="font-semibold text-ink">{c.name}</span>
                                {hasValue(c.role) && <span className="text-mute">{c.role}</span>}
                                {hasValue(c.email) && (
                                  <a
                                    href={`mailto:${c.email}`}
                                    className="truncate text-info hover:underline"
                                  >
                                    {c.email}
                                  </a>
                                )}
                                {hasValue(c.phone) && (
                                  <a href={`tel:${c.phone}`} className="text-gold hover:underline">
                                    {c.phone}
                                  </a>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PurchasedLeadsDashboard;

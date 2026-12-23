/**
 * SAFEPAY PAYMENT GATEWAY — configuration, hosted-checkout URL, API calls,
 * webhook signature verification.
 *
 * Every wire-format detail below is taken from Safepay's official docs
 * (safepay-docs.netlify.app) and cross-checked against the official Node SDK
 * source (github.com/getsafepay/node-core):
 *
 *   - session creation   POST /order/payments/v3/          (express-checkout guide)
 *   - checkout auth      POST /client/passport/v1/token    (express-checkout guide)
 *   - tracker status     GET  /reporter/api/v1/payments/{tracker}
 *   - checkout URL       src/Checkout.ts — host + query built byte-for-byte
 *                        the way the SDK builds it
 *   - webhook signature  HMAC-SHA512 (hex) over the RAW request body, keyed
 *                        by the endpoint's shared secret, header X-SFPY-SIGNATURE
 *                        (verify-hmac-signatures guide)
 *
 * Environments (SAFEPAY_ENV, default "sandbox"):
 *
 *   sandbox     API https://sandbox.api.getsafepay.com   checkout …/embedded/
 *   production  API https://api.getsafepay.com           checkout https://getsafepay.com/embedded/
 *
 * Note the production checkout host is NOT api.getsafepay.com — the SDK's
 * hostUrls map says getsafepay.com, and the API host differs from it. Keep
 * the two apart.
 *
 * Three secrets, none interchangeable (all from the dashboard):
 *   SAFEPAY_API_KEY        public  "sec_…"   identifies the account
 *   SAFEPAY_SECRET_KEY     private           authenticates server API calls
 *   SAFEPAY_WEBHOOK_SECRET private           HMAC key for webhook signatures
 *
 * Secrets live only in Supabase Edge Function secrets — never in the browser.
 */

export interface SafepayCredentials {
  /** Public API key ("sec_…") — sent as `merchant_api_key`. */
  apiKey: string;
  /** Private API secret — sent as the X-SFPY-MERCHANT-SECRET header. */
  secretKey: string;
  /** Endpoint shared secret for webhook HMAC; null when not configured. */
  webhookSecret: string | null;
  /** API base URL for the selected environment. */
  apiHost: string;
  /** Hosted-checkout base URL for the selected environment. */
  checkoutHost: string;
  environment: 'sandbox' | 'production';
}

const HOSTS = {
  sandbox: {
    api: 'https://sandbox.api.getsafepay.com',
    checkout: 'https://sandbox.api.getsafepay.com/embedded/',
  },
  production: {
    api: 'https://api.getsafepay.com',
    checkout: 'https://getsafepay.com/embedded/',
  },
} as const;

/**
 * Reads the credentials. Returns null when the API key or secret key is
 * missing so callers can fail with a clear message instead of a cryptic
 * HTTP 401. The webhook secret is optional here: checkout must keep working
 * even if only the webhook key is missing (the webhook leg then rejects
 * with a 500 so Safepay keeps retrying until the secret is set).
 */
export function loadSafepay(): SafepayCredentials | null {
  const apiKey = Deno.env.get('SAFEPAY_API_KEY');
  const secretKey = Deno.env.get('SAFEPAY_SECRET_KEY');
  if (!apiKey || !secretKey) return null;

  const env = (Deno.env.get('SAFEPAY_ENV') ?? 'sandbox').toLowerCase();
  const environment = env === 'production' ? 'production' : 'sandbox';

  return {
    apiKey,
    secretKey,
    webhookSecret: Deno.env.get('SAFEPAY_WEBHOOK_SECRET') || null,
    apiHost: HOSTS[environment].api,
    checkoutHost: HOSTS[environment].checkout,
    environment,
  };
}

/* ------------------------------------------------------------------ */
/* API calls                                                          */
/* ------------------------------------------------------------------ */

interface SafepayEnvelope<T> {
  data?: T;
  status?: { errors?: string[]; message?: string };
}

async function apiPost<T>(
  creds: SafepayCredentials,
  path: string,
  body: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`${creds.apiHost}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-SFPY-MERCHANT-SECRET': creds.secretKey,
    },
    body: JSON.stringify(body),
  });

  let payload: SafepayEnvelope<T> | null = null;
  try {
    payload = await res.json();
  } catch {
    /* non-JSON error body — handled below */
  }

  if (!res.ok) {
    const detail = payload?.status?.errors?.join('; ') ?? `HTTP ${res.status}`;
    throw new Error(`Safepay ${path} failed: ${detail}`);
  }
  const message = payload?.status?.message;
  if (message && message !== 'success') {
    const detail = payload?.status?.errors?.join('; ') ?? message;
    throw new Error(`Safepay ${path} failed: ${detail}`);
  }
  if (payload?.data === undefined || payload?.data === null) {
    throw new Error(`Safepay ${path} returned no data`);
  }
  return payload.data;
}

export interface PaymentSession {
  /** Tracker token — the payment session's identity. */
  tracker: string;
  /** Which intents this account can use (CYBERSOURCE, RAAST, …). */
  capabilities: Record<string, boolean>;
}

/**
 * Creates the payment tracker (the "payment session").
 *
 * `amount` is in the currency's lowest denomination — PKR paisa
 * (PKR 100.00 → 10000), same convention as JazzCash.
 *
 * `entry_mode: "raw"` is what Safepay's own hosted-checkout example sends;
 * the buyer types card details on Safepay's page, never on ours, so PCI
 * scope stays with them.
 *
 * `metadata.order_id` rides along into every webhook so the return leg can
 * match an order even if the tracker reference was overwritten by a retry.
 */
export async function createPaymentSession(
  creds: SafepayCredentials,
  opts: { amountMinor: number; orderId: number | string; currency?: string },
): Promise<PaymentSession> {
  const data = await apiPost<{ tracker?: { token?: string }; capabilities?: Record<string, boolean> }>(
    creds,
    '/order/payments/v3/',
    {
      merchant_api_key: creds.apiKey,
      intent: 'CYBERSOURCE', // cards initially; the hosted page offers Raast too
      mode: 'payment',
      entry_mode: 'raw',
      currency: opts.currency ?? 'PKR',
      amount: opts.amountMinor,
      metadata: { source: 'hosted', order_id: String(opts.orderId) },
      include_fees: false, // MDR stays ours — the buyer pays the sticker price
    },
  );

  const tracker = data?.tracker?.token;
  if (!tracker) throw new Error('Safepay session response had no tracker token');
  return { tracker, capabilities: data?.capabilities ?? {} };
}

/**
 * Short-lived (1 hour) authentication token for the hosted checkout page.
 * Both legs authenticate with the same X-SFPY-MERCHANT-SECRET header —
 * the SDK reuses one secret-authenticated client for both calls.
 */
export async function createPassportToken(creds: SafepayCredentials): Promise<string> {
  const data = await apiPost<string>(creds, '/client/passport/v1/token', {});
  if (typeof data !== 'string' || !data) {
    throw new Error('Safepay passport response had no token');
  }
  return data;
}

export interface TrackerStatus {
  /** TRACKER_ENDED means paid; CANCELLED/EXPIRED mean dead. */
  state: string;
  /** quote_amount in lowest denomination (paisa). */
  amount: number;
  currency: string;
}

/**
 * Fetches the authoritative tracker state. This is what the browser-return
 * leg trusts — never the redirect query alone. Returns null for any HTTP
 * failure or malformed body (bogus tracker, network blip).
 */
export async function fetchTracker(
  creds: SafepayCredentials,
  tracker: string,
): Promise<TrackerStatus | null> {
  try {
    const res = await fetch(
      `${creds.apiHost}/reporter/api/v1/payments/${encodeURIComponent(tracker)}`,
      { headers: { 'X-SFPY-MERCHANT-SECRET': creds.secretKey } },
    );
    if (!res.ok) return null;

    const payload: SafepayEnvelope<{ tracker?: any }> = await res.json();
    const t = payload?.data?.tracker;
    if (!t || typeof t.state !== 'string') return null;

    const quote = t.purchase_totals?.quote_amount ?? {};
    return {
      state: t.state,
      amount: Number(quote.amount),
      currency: String(quote.currency ?? ''),
    };
  } catch (err) {
    console.error('safepay: fetchTracker error', err);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Checkout URL                                                        */
/* ------------------------------------------------------------------ */

/**
 * Builds the hosted-checkout URL exactly the way the official SDK does
 * (node-core src/Checkout.ts): base host + `environment` first, then the
 * params in order, each component percent-encoded, joined with '&'.
 *
 * After payment Safepay appends `?tracker=track_…` to redirectUrl — that
 * query parameter is how the buyer comes home.
 */
export function buildCheckoutUrl(
  creds: SafepayCredentials,
  opts: {
    tracker: string;
    tbt: string;
    redirectUrl: string;
    cancelUrl: string;
    source?: string;
  },
): string {
  const params: Array<[string, string]> = [
    ['environment', creds.environment],
    ['tracker', opts.tracker],
    ['tbt', opts.tbt],
    ['source', opts.source ?? 'hosted'],
    ['redirect_url', opts.redirectUrl],
    ['cancel_url', opts.cancelUrl],
  ];
  const query = params
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  return `${creds.checkoutHost}?${query}`;
}

/* ------------------------------------------------------------------ */
/* Webhook signatures                                                  */
/* ------------------------------------------------------------------ */

/**
 * HMAC-SHA512 (hex) over the RAW request body, keyed by the endpoint's
 * shared secret — Safepay's documented recipe:
 *
 *   const data = Buffer.from(JSON.stringify(payload));
 *   crypto.createHmac('sha512', secret).update(data).digest('hex');
 *
 * Sign the bytes exactly as received: re-serializing a parsed object could
 * reorder keys or change whitespace and break every signature.
 */
export async function signWebhook(rawBody: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  return [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Constant-time, case-insensitive hex comparison — same rules as the
 * JazzCash secure hash: casing from either side must be accepted, and a
 * length mismatch or empty value is always a failure.
 */
export function signatureMatches(received: string, expected: string): boolean {
  const a = (received ?? '').trim().toLowerCase();
  const b = (expected ?? '').trim().toLowerCase();
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------------------------------------------ */
/* Money                                                               */
/* ------------------------------------------------------------------ */

/** PKR -> paisa. Safepay takes the lowest denomination (PKR 100 = 10000). */
export function toPaisa(amountPkr: number): number {
  return Math.round(amountPkr * 100);
}

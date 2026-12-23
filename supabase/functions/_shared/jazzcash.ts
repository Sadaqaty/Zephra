/**
 * JAZZCASH PAYMENT GATEWAY — configuration, request signing, response checks.
 *
 * The signing scheme below is verified byte-for-byte against the worked example
 * in JazzCash's own Hashing Scheme doc (formerly sandbox.jazzcash.com.pk;
 * archived at web.archive.org, snapshot 2025-07-25):
 *
 *   secret "0F5DD14AE2", pp_MerchantID=MER123, pp_OrderInfo=A48cvE28,
 *   pp_Amount=2995  ->  message "0F5DD14AE2&2995&MER123&A48cvE28"
 *   HMAC-SHA256(key = secret) = c7689cda7474eb1adcd343fd0c0b676bad0ba66361cc46db589bdb0da4c1c867
 *
 * Rules that matter (each one has bitten integrators):
 *   - every field beginning with "pp" (pp_* AND ppmpf_*), excluding pp_SecureHash
 *   - drop empty values — JazzCash skips them, your hash must too
 *   - sort by FIELD NAME (ASCII), then join the VALUES with "&"
 *   - prepend the Integrity Salt: "salt&v1&v2..."
 *   - HMAC-SHA256 keyed by the Integrity Salt, hex
 *
 * Secrets live only in Supabase Edge Function secrets — never in the browser.
 */

export interface JazzCashCredentials {
  merchantId: string;
  password: string;
  salt: string;
  /** Hosted-checkout page the browser is POSTed to. */
  endpoint: string;
}

/**
 * Hosted checkout (HTTP POST / page redirection) endpoints.
 *
 * JazzCash consolidated its portals onto onlinepayments.jazzcash.com.pk in
 * 2026; the old hosts (sandbox.jazzcash.com.pk, payments.jazzcash.com.pk)
 * no longer resolve to a working service. The URL below is verified against
 * the live platform itself:
 *
 *   - it appears in the official portal bundle AND the official OpenAPI spec
 *     (…/payment-orchestrator/swagger/v1/swagger.json)
 *   - GET  -> 405 (POST-only, as a form target should be)
 *   - POST -> 302 (gateway processes and redirects)
 *   - a wrong path on the same host -> 404 (control test)
 *
 * LIVE uses the same platform host: the production merchant portal
 * (merchant-frontend) drives the very same payment-orchestrator service.
 * Confirm against the integration PDF Jazz issues with live credentials —
 * if it names a different host, set JAZZCASH_ENDPOINT to override.
 */
const ORCHESTRATOR = 'https://onlinepayments.jazzcash.com.pk/payment-orchestrator';
export const SANDBOX_ENDPOINT =
  `${ORCHESTRATOR}/CustomerPortal/transactionmanagement/merchantform`;
export const LIVE_ENDPOINT =
  `${ORCHESTRATOR}/CustomerPortal/transactionmanagement/merchantform`;

/**
 * Reads the three merchant credentials. Returns null when they are missing so
 * callers can fail with a clear message instead of a cryptic hash error.
 *
 * JAZZCASH_ENV picks the endpoint: "sandbox" (default) or "live".
 * JAZZCASH_ENDPOINT overrides it outright — JazzCash's integration PDF is the
 * authoritative source for your account, so use it if it disagrees.
 */
export function loadJazzCash(): JazzCashCredentials | null {
  const merchantId = Deno.env.get('JAZZCASH_MERCHANT_ID');
  const password = Deno.env.get('JAZZCASH_PASSWORD');
  const salt = Deno.env.get('JAZZCASH_INTEGRITY_SALT');
  if (!merchantId || !password || !salt) return null;

  const env = (Deno.env.get('JAZZCASH_ENV') ?? 'sandbox').toLowerCase();
  const endpoint =
    Deno.env.get('JAZZCASH_ENDPOINT') || (env === 'live' ? LIVE_ENDPOINT : SANDBOX_ENDPOINT);

  return { merchantId, password, salt, endpoint };
}

/**
 * JazzCash hashes UTF-8 then re-reads the bytes as ISO-8859-1. Those agree only
 * for ASCII, so every free-text field is stripped to printable ASCII first —
 * otherwise a single non-ASCII character makes the hash irrecoverably wrong.
 */
export function ascii(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[^\x20-\x7E]/g, '');
}

/** Computes `pp_SecureHash` for a set of pp_ fields. */
export async function signFields(
  fields: Record<string, string>,
  salt: string,
): Promise<string> {
  const message = buildMessage(fields, salt);
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(salt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** The exact pre-hash string: "salt&value1&value2..." */
export function buildMessage(fields: Record<string, string>, salt: string): string {
  const values = Object.keys(fields)
    .filter(
      (name) =>
        // JazzCash says "all fields beginning with PP" — that covers both the
        // pp_* parameters and the ppmpf_* custom fields, so the prefix test is
        // deliberately `pp` rather than `pp_`. Anything else (framework noise,
        // our own bookkeeping) must never enter the digest.
        name.startsWith('pp') &&
        name !== 'pp_SecureHash' &&
        fields[name] !== '' &&
        fields[name] !== undefined &&
        fields[name] !== null,
    )
    .sort() // ASCII ascending, as JazzCash specifies
    .map((name) => fields[name]);
  return [salt, ...values].join('&');
}

/**
 * Constant-time, case-insensitive hex comparison.
 *
 * Case-insensitive because JazzCash's own docs print the reference digest in
 * lowercase while most published integrations send uppercase — the gateway
 * accepts either, so a mismatch here always means a real problem, never casing.
 */
export function secureHashMatches(received: string, expected: string): boolean {
  const a = (received ?? '').trim().toLowerCase();
  const b = (expected ?? '').trim().toLowerCase();
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * `yyyyMMddHHmmss` in Pakistan Standard Time (UTC+5, no DST) — the format
 * pp_TxnDateTime / pp_TxnExpiryDateTime require. A clock in the wrong zone is
 * the usual cause of "Transaction Expired" (116).
 */
export function karachiStamp(date: Date = new Date()): string {
  const pk = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${pk.getUTCFullYear()}${p(pk.getUTCMonth() + 1)}${p(pk.getUTCDate())}` +
    `${p(pk.getUTCHours())}${p(pk.getUTCMinutes())}${p(pk.getUTCSeconds())}`
  );
}

/** PKR -> paisa. JazzCash takes an integer with no decimals (PKR 100 = 10000). */
export function toPaisa(amountPkr: number): number {
  return Math.round(amountPkr * 100);
}

/** Success is 000; these mean "not final yet" and must not be treated as failure. */
export const PENDING_RESPONSE_CODES = new Set(['124', '157', '210', '156']);
export const SUCCESS_RESPONSE_CODE = '000';

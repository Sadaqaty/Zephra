import { adminClient } from '../_shared/http.ts';
import {
  fetchTracker,
  loadSafepay,
  signWebhook,
  signatureMatches,
  toPaisa,
} from '../_shared/safepay.ts';

/**
 * SAFEPAY-RETURN  (PUBLIC — deploy with `--no-verify-jwt`)
 *
 * Two ways back from a payment, both handled here:
 *
 *   1. BROWSER RETURN — Safepay redirects the buyer to
 *      `…/safepay-return?tracker=track_…`. The query alone proves nothing, so
 *      this leg re-fetches the tracker from Safepay's API (authenticated with
 *      the secret key) and trusts only that answer: TRACKER_ENDED = paid.
 *
 *   2. WEBHOOK — Safepay POSTs events (payment.succeeded / payment.failed)
 *      with an X-SFPY-SIGNATURE header: HMAC-SHA512 (hex) over the raw body,
 *      keyed by the endpoint's shared secret. A forged POST cannot produce a
 *      valid signature without the secret.
 *
 * This is the ONLY code path in live mode that may mark an order paid. Both
 * legs: verify authenticity → match the order → re-check amount + currency →
 * write the payment fields → call fulfill_order (service-role only). Every
 * update is status-guarded and fulfill_order itself is idempotent, so
 * duplicate deliveries (webhook retries, Back button, double tab) never
 * double-fulfil.
 *
 * Deploy with:
 *   npx supabase functions deploy safepay-return --no-verify-jwt
 */
Deno.serve(async (req) => {
  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '');

  // --- Webhook leg ---------------------------------------------------------
  // A signed event always carries X-SFPY-SIGNATURE; a browser navigation
  // never does, so the header cleanly separates the two entry points.
  const signature = req.headers.get('x-sfpy-signature');
  if (req.method === 'POST' && signature) {
    return await handleWebhook(req, signature);
  }

  // --- Browser leg ---------------------------------------------------------
  if (req.method !== 'GET' && req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const url = new URL(req.url);
  const tracker = url.searchParams.get('tracker');
  // A GET without a tracker means someone opened the URL by hand.
  if (!tracker) return redirect(`${appUrl}/vault`);

  const creds = loadSafepay();
  if (!creds) {
    console.error('safepay-return: credentials not configured');
    return redirect(`${appUrl}/vault?payment=error`);
  }

  // 1. Ask Safepay, not the query string, whether this payment happened.
  const status = await fetchTracker(creds, tracker);
  if (!status) {
    console.error('safepay-return: tracker fetch failed', { tracker });
    return redirect(`${appUrl}/vault?payment=error`);
  }

  try {
    const admin = await adminClient();
    const { data: orders, error: loadErr } = await admin
      .from('orders')
      .select('*')
      .eq('payment_transaction_id', tracker)
      .limit(1);

    if (loadErr) {
      console.error('safepay-return: order load error', loadErr);
      return redirect(`${appUrl}/vault?payment=error`);
    }
    const order = orders?.[0];
    // No order owns this tracker yet — a retry may have overwritten the
    // reference; the webhook (matched by metadata.order_id) settles it.
    if (!order) return redirect(`${appUrl}/vault?payment=pending`);

    // --- Idempotency: a repeat visit must not double-fulfil -----------------
    if (order.status === 'fulfilled' || order.status === 'delivered') {
      return redirect(`${appUrl}/vault?payment=success&order=${order.id}`);
    }
    if (order.status === 'cancelled') {
      return redirect(`${appUrl}/vault?payment=failed&order=${order.id}`);
    }

    // 2. Paid?
    if (status.state === 'TRACKER_ENDED') {
      // 3. Amount and currency — Safepay's quote is what the buyer paid.
      const expectedPaisa = toPaisa(Number(order.total_price_pkr) || 0);
      if (status.currency !== 'PKR' || !Number.isFinite(status.amount) || status.amount !== expectedPaisa) {
        console.error('safepay-return: amount/currency mismatch', {
          order: order.id,
          tracker,
          expectedPaisa,
          gotPaisa: status.amount,
          currency: status.currency,
        });
        return redirect(`${appUrl}/vault?payment=error&order=${order.id}`);
      }

      const { error: payErr } = await admin
        .from('orders')
        .update({
          status: 'payment_processing',
          payment_verified_at: new Date().toISOString(),
          payment_method: 'safepay',
          payment_transaction_id: tracker,
        })
        .eq('id', order.id)
        .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);

      if (payErr) {
        console.error('safepay-return: could not record payment', payErr);
        // Money WAS taken — never report this as a failed payment.
        return redirect(`${appUrl}/vault?payment=error&order=${order.id}`);
      }

      const { data: fulfillment, error: fulfillErr } = await admin.rpc('fulfill_order', {
        p_order_id: order.id,
      });

      if (fulfillErr) {
        // Payment is recorded; provisioning failed and must be retried by hand.
        console.error('safepay-return: fulfillment failed after payment', fulfillErr);
        return redirect(`${appUrl}/vault?payment=error&order=${order.id}`);
      }

      console.log('safepay-return: fulfilled', {
        order: order.id,
        tracker,
        delivered: (fulfillment as any)?.delivered,
      });
      return redirect(`${appUrl}/vault?payment=success&order=${order.id}`);
    }

    // 4. Dead ends — the session was cancelled or expired without payment.
    if (status.state === 'TRACKER_CANCELLED' || status.state === 'TRACKER_EXPIRED') {
      await admin
        .from('orders')
        .update({ status: 'payment_failed' })
        .eq('id', order.id)
        .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);
      return redirect(`${appUrl}/vault?payment=failed&order=${order.id}`);
    }

    // 5. Still in progress (STARTED / ENROLLED / AUTHORIZED …) — the webhook
    //    will finish the job; show the amber banner, never a failure.
    await admin
      .from('orders')
      .update({ status: 'payment_processing' })
      .eq('id', order.id)
      .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);
    return redirect(`${appUrl}/vault?payment=pending&order=${order.id}`);
  } catch (err) {
    console.error('safepay-return unexpected error', err);
    return redirect(`${appUrl}/vault?payment=error`);
  }
});

/* ---------------------------------------------------------------------- */
/* Webhook leg                                                            */
/* ---------------------------------------------------------------------- */

/**
 * Verifies and applies a Safepay webhook. Always answers 200 once the
 * signature is valid and the event understood — Safepay retries anything
 * else every few minutes, which is exactly what we want for a failed
 * fulfilment, but not for an amount mismatch that a retry cannot fix.
 */
async function handleWebhook(req: Request, signature: string): Promise<Response> {
  const raw = await req.text();

  const secret = Deno.env.get('SAFEPAY_WEBHOOK_SECRET');
  if (!secret) {
    // Never acknowledge an event we cannot authenticate.
    console.error('safepay-return: SAFEPAY_WEBHOOK_SECRET not configured');
    return new Response('Webhook secret not configured', { status: 500 });
  }

  // --- 1. Signature (HMAC-SHA512 over the raw body) ------------------------
  const expected = await signWebhook(raw, secret);
  if (!signatureMatches(signature, expected)) {
    // Do NOT acknowledge: an unsigned claim must never look like a payment.
    console.error('safepay-return: webhook signature mismatch');
    return new Response('Invalid signature', { status: 403 });
  }

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response('Bad payload', { status: 400 });
  }

  const type = String(event?.type ?? '');
  const data = event?.data ?? {};
  const tracker = String(data?.tracker ?? '');

  try {
    if (type === 'payment.succeeded') return await onPaymentSucceeded(data, tracker);
    if (type === 'payment.failed') return await onPaymentFailed(data, tracker);

    // Refunds, voids, authorisations: acknowledge and move on — Zephra has
    // no automatic handling for them, and retrying would loop forever.
    console.log('safepay-return: ignoring webhook event', { type, tracker });
    return new Response('OK', { status: 200 });
  } catch (err) {
    // Business logic failed AFTER signature verification: let Safepay
    // retry — a transient DB error must not lose a paid order.
    console.error('safepay-return: webhook handling failed', { type, tracker, err });
    return new Response('Handler error', { status: 500 });
  }
}

async function onPaymentSucceeded(data: any, tracker: string): Promise<Response> {
  const admin = await adminClient();

  // metadata.order_id is authoritative (set when the session was created);
  // the tracker is the fallback for events without metadata.
  let orderId = Number(data?.metadata?.order_id);
  let order: any = null;

  if (Number.isFinite(orderId) && orderId >= 1) {
    const { data: rows } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .limit(1);
    order = rows?.[0] ?? null;
  }
  if (!order && tracker) {
    const { data: rows } = await admin
      .from('orders')
      .select('*')
      .eq('payment_transaction_id', tracker)
      .limit(1);
    order = rows?.[0] ?? null;
    orderId = Number(order?.id ?? NaN);
  }

  if (!order) {
    // Signed by Safepay but matching no order — never invent one.
    console.error('safepay-return: succeeded webhook matched no order', {
      tracker,
      metadata: data?.metadata,
    });
    return new Response('OK', { status: 200 });
  }

  // --- Idempotency: retries and the browser leg race here ------------------
  if (order.status === 'fulfilled' || order.status === 'delivered') {
    return new Response('OK', { status: 200 });
  }
  if (order.status === 'cancelled') {
    console.error('safepay-return: payment succeeded on a CANCELLED order', {
      order: order.id,
      tracker,
      amount: data?.amount,
    });
    // Money was taken against a cancelled order: surface it loudly; the
    // recovery SQL in DEPLOYMENT.md fulfils or refunds it by hand.
    return new Response('OK', { status: 200 });
  }

  // --- Amount and currency --------------------------------------------------
  const expectedPaisa = toPaisa(Number(order.total_price_pkr) || 0);
  const gotPaisa = Number(data?.amount);
  if (data?.currency !== 'PKR' || !Number.isFinite(gotPaisa) || gotPaisa !== expectedPaisa) {
    console.error('safepay-return: webhook amount/currency mismatch', {
      order: order.id,
      tracker,
      expectedPaisa,
      gotPaisa: data?.amount,
      currency: data?.currency,
    });
    return new Response('OK', { status: 200 }); // acked, but never fulfil on a wrong amount
  }

  const { error: payErr } = await admin
    .from('orders')
    .update({
      status: 'payment_processing',
      payment_verified_at: new Date().toISOString(),
      payment_method: 'safepay',
      payment_transaction_id: tracker || order.payment_transaction_id,
    })
    .eq('id', order.id)
    .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);

  if (payErr) {
    console.error('safepay-return: could not record payment', payErr);
    return new Response('Retry', { status: 500 }); // money taken — keep it in the retry queue
  }

  const { data: fulfillment, error: fulfillErr } = await admin.rpc('fulfill_order', {
    p_order_id: order.id,
  });

  if (fulfillErr) {
    console.error('safepay-return: fulfillment failed after payment', fulfillErr);
    return new Response('Retry', { status: 500 });
  }

  console.log('safepay-return: webhook fulfilled', {
    order: order.id,
    tracker,
    delivered: (fulfillment as any)?.delivered,
  });
  return new Response('OK', { status: 200 });
}

async function onPaymentFailed(data: any, tracker: string): Promise<Response> {
  const admin = await adminClient();

  let order: any = null;
  const orderId = Number(data?.metadata?.order_id);
  if (Number.isFinite(orderId) && orderId >= 1) {
    const { data: rows } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .limit(1);
    order = rows?.[0] ?? null;
  }
  if (!order && tracker) {
    const { data: rows } = await admin
      .from('orders')
      .select('*')
      .eq('payment_transaction_id', tracker)
      .limit(1);
    order = rows?.[0] ?? null;
  }

  if (!order) return new Response('OK', { status: 200 });

  // A later attempt may have succeeded — never downgrade a paid order.
  if (order.status === 'fulfilled' || order.status === 'delivered') {
    return new Response('OK', { status: 200 });
  }

  const { error } = await admin
    .from('orders')
    .update({ status: 'payment_failed' })
    .eq('id', order.id)
    .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);

  if (error) {
    console.error('safepay-return: could not mark payment failed', error);
    return new Response('Retry', { status: 500 });
  }

  console.log('safepay-return: webhook marked failed', {
    order: order.id,
    tracker,
    category: data?.category,
    message: data?.message,
  });
  return new Response('OK', { status: 200 });
}

/* ---------------------------------------------------------------------- */
/* Browser bounce                                                         */
/* ---------------------------------------------------------------------- */

/**
 * Answers the browser's return navigation with a redirect into the SPA.
 * Both a meta refresh and a script fallback: the buyer always lands somewhere
 * sensible even if one of them is stripped.
 */
function redirect(target: string): Response {
  const safe = target
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>Returning to Zephra…</title>
<meta http-equiv="refresh" content="0;url=${safe}">
<style>body{background:#0b0d12;color:#9199a6;font:15px/1.6 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}a{color:#d99b38}</style>
</head>
<body>
<p>Returning to Zephra… <a href="${safe}">continue</a></p>
<script>location.replace(${JSON.stringify(target)});</script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

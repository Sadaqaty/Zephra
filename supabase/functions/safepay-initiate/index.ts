import { json, requireUser, adminClient } from '../_shared/http.ts';
import {
  buildCheckoutUrl,
  createPassportToken,
  createPaymentSession,
  loadSafepay,
  toPaisa,
} from '../_shared/safepay.ts';

/**
 * SAFEPAY-INITIATE  (authenticated — called by the signed-in buyer's browser)
 *
 * Turns an existing pending order into a hosted-checkout URL. The browser then
 * navigates away from the SPA to Safepay's own domain, so the buyer types card
 * details there and our code never sees them.
 *
 * Returns `{ mode: 'test' }` while PAYMENT_MODE is not "live", which tells the
 * client to keep using confirm-payment — the fake-payment dev flow is unchanged.
 *
 * What the client can NOT do here:
 *   - choose the amount          (recomputed from pricing_tiers by the trigger)
 *   - pick someone else's order  (ownership is checked)
 *   - mark it paid               (only the signed return leg may do that)
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers':
          'authorization, x-client-info, apikey, content-type, x-ingest-secret',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
    });
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // Dev/test mode: no gateway involved, confirm-payment handles everything.
  const mode = (Deno.env.get('PAYMENT_MODE') ?? 'test').toLowerCase();
  if (mode !== 'live') return json({ mode: 'test' });

  const creds = loadSafepay();
  if (!creds) {
    return json(
      {
        error:
          'Safepay is not configured. Set SAFEPAY_API_KEY, SAFEPAY_SECRET_KEY and SAFEPAY_WEBHOOK_SECRET as Edge Function secrets.',
      },
      500,
    );
  }

  const { user, error: authError } = await requireUser(req);
  if (authError) return authError;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const orderId = Number(body?.order_id);
  if (!Number.isFinite(orderId)) return json({ error: 'order_id is required' }, 400);

  try {
    const admin = await adminClient();

    const { data: orders, error: loadErr } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .limit(1);

    if (loadErr) {
      console.error('safepay-initiate: order load error', loadErr);
      return json({ error: 'Could not load order' }, 500);
    }
    const order = orders?.[0];
    if (!order) return json({ error: 'Order not found' }, 404);
    if (order.user_id !== user.id) return json({ error: 'Not your order' }, 403);

    if (order.status === 'fulfilled' || order.status === 'delivered') {
      // The client falls through to confirm-payment, which returns the
      // already-fulfilled order — same contract as the JazzCash leg.
      return json({ mode: 'test', already_fulfilled: true });
    }
    if (order.status === 'cancelled') {
      return json({ error: 'This order was cancelled' }, 400);
    }

    if (order.payment_method !== 'safepay') {
      return json(
        { error: 'Live payments currently support card and bank checkout only.' },
        400,
      );
    }

    // Amount comes from the server-computed column, never from the request.
    const paisa = toPaisa(Number(order.total_price_pkr) || 0);
    if (paisa < 100) {
      return json({ error: 'The order total is below the PKR 1.00 gateway minimum.' }, 400);
    }

    // 1. Payment session → tracker token.
    const session = await createPaymentSession(creds, {
      amountMinor: paisa,
      orderId: order.id,
    });

    // 2. Short-lived checkout authentication token (1 hour).
    const tbt = await createPassportToken(creds);

    // 3. Hosted-checkout URL. Safepay appends `?tracker=…` when it sends
    //    the buyer back, which is how the return leg identifies the order.
    const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '');
    const checkoutUrl = buildCheckoutUrl(creds, {
      tracker: session.tracker,
      tbt,
      redirectUrl: `${appUrl}/vault`,
      // A cancelled checkout must report itself, otherwise /vault waits on a
      // fulfilment webhook that will never arrive for an abandoned payment.
      cancelUrl: `${appUrl}/vault?payment=failed`,
    });

    // Persist the tracker so the return leg can match this exact attempt.
    // The pricing trigger recomputes total_price_pkr from pricing_tiers,
    // which is deterministic, so the amount we just sessioned stays authoritative.
    const { error: saveErr } = await admin
      .from('orders')
      .update({
        payment_transaction_id: session.tracker,
        status: 'payment_processing',
      })
      .eq('id', order.id)
      .eq('user_id', user.id)
      .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);

    if (saveErr) {
      console.error('safepay-initiate: could not store tracker', saveErr);
      return json({ error: 'Could not prepare the payment' }, 500);
    }

    console.log('safepay-initiate: session created', {
      order: order.id,
      tracker: session.tracker,
      capabilities: session.capabilities,
      paisa,
    });

    return json({ mode: 'safepay', checkout_url: checkoutUrl });
  } catch (err) {
    console.error('safepay-initiate unexpected error', err);
    const detail = err instanceof Error ? err.message : 'Unexpected server error';
    return json({ error: `Could not start the payment: ${detail}` }, 502);
  }
});

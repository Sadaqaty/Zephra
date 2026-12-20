import { json, requireUser, adminClient } from '../_shared/http.ts';
import {
  ascii,
  karachiStamp,
  loadJazzCash,
  signFields,
  toPaisa,
} from '../_shared/jazzcash.ts';

/**
 * JAZZCASH-INITIATE  (authenticated — called by the signed-in buyer's browser)
 *
 * Turns an existing pending order into a signed JazzCash hosted-checkout form.
 * The client then POSTs these fields to the gateway page as a real navigation,
 * so the buyer pays on JazzCash's domain and never touches our secrets.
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

  const creds = loadJazzCash();
  if (!creds) {
    return json(
      {
        error:
          'JazzCash is not configured. Set JAZZCASH_MERCHANT_ID, JAZZCASH_PASSWORD and JAZZCASH_INTEGRITY_SALT as Edge Function secrets.',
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
      console.error('jazzcash-initiate: order load error', loadErr);
      return json({ error: 'Could not load order' }, 500);
    }
    const order = orders?.[0];
    if (!order) return json({ error: 'Order not found' }, 404);
    if (order.user_id !== user.id) return json({ error: 'Not your order' }, 403);

    if (order.status === 'fulfilled' || order.status === 'delivered') {
      return json({ mode: 'test', already_fulfilled: true });
    }
    if (order.status === 'cancelled') {
      return json({ error: 'This order was cancelled' }, 400);
    }

    if (order.payment_method !== 'jazzcash') {
      return json(
        { error: 'Live payments currently support JazzCash only. Choose JazzCash at checkout.' },
        400,
      );
    }

    // Amount comes from the server-computed column, never from the request.
    const paisa = toPaisa(Number(order.total_price_pkr) || 0);
    if (paisa < 100) {
      return json({ error: 'The order total is below the PKR 1.00 gateway minimum.' }, 400);
    }

    const now = new Date();
    const txnRef = `T${karachiStamp(now)}${order.id}`;

    const fields: Record<string, string> = {
      pp_Version: '1.1',
      pp_TxnType: 'MWALLET',
      pp_Language: 'EN',
      pp_MerchantID: creds.merchantId,
      pp_Password: creds.password,
      pp_TxnRefNo: txnRef,
      pp_Amount: String(paisa),
      pp_TxnCurrency: 'PKR',
      pp_TxnDateTime: karachiStamp(now),
      pp_TxnExpiryDateTime: karachiStamp(new Date(now.getTime() + 60 * 60 * 1000)),
      pp_BillReference: ascii(`order_${order.id}`),
      pp_Description: ascii(`Zephra order ${order.id} - ${order.total_leads} leads`),
      // The gateway POSTs its signed result here, then we bounce the browser on.
      pp_ReturnURL: returnURL(),
      ppmpf_1: String(order.id),
      // Echoed back on the return leg so we can double-check the order identity.
      ppmpf_2: ascii(String(body?.mobile_number ?? '')),
    };

    fields.pp_SecureHash = await signFields(fields, creds.salt);

    // Persist the reference so the return leg can match this exact attempt.
    // The pricing trigger recomputes total_price_pkr from pricing_tiers, which
    // is deterministic, so the amount we just signed stays authoritative.
    const { error: saveErr } = await admin
      .from('orders')
      .update({
        payment_transaction_id: txnRef,
        status: 'payment_processing',
      })
      .eq('id', order.id)
      .eq('user_id', user.id)
      .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);

    if (saveErr) {
      console.error('jazzcash-initiate: could not store txn ref', saveErr);
      return json({ error: 'Could not prepare the payment' }, 500);
    }

    return json({ mode: 'jazzcash', form_action: creds.endpoint, fields });
  } catch (err) {
    console.error('jazzcash-initiate unexpected error', err);
    return json({ error: 'Unexpected server error' }, 500);
  }
});

/** Where JazzCash sends the buyer back to — this function itself. */
function returnURL(): string {
  const base = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  return `${base}/functions/v1/jazzcash-return`;
}

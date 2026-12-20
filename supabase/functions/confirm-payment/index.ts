import { json, requireUser, adminClient } from '../_shared/http.ts';

/**
 * CONFIRM-PAYMENT  (test / sandbox mode)
 * Authenticated. Verifies the caller owns the order, marks it paid, then runs
 * the server-side fulfillment that unlocks contacts.
 *
 * LIVE MODE: set PAYMENT_MODE=live and this endpoint refuses to run. Your real
 * JazzCash / Stripe webhook must then call `fulfill_order` directly with the
 * service_role key — the exact same code path, just a trusted caller.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers':
          'authorization, x-client-info, apikey, content-type, x-ingest-secret',
      },
    });
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const mode = (Deno.env.get('PAYMENT_MODE') ?? 'test').toLowerCase();
  if (mode !== 'test') {
    return json(
      {
        error:
          'Test payments are disabled (PAYMENT_MODE=live). Payments must be confirmed by the payment gateway webhook.',
      },
      403,
    );
  }

  const { user, error: authError } = await requireUser(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const orderId = Number(body?.order_id);
    if (!Number.isFinite(orderId)) {
      return json({ error: 'order_id is required' }, 400);
    }

    const admin = await adminClient();

    // --- Load and ownership-check the order ---------------------------------
    const { data: orders, error: loadErr } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .limit(1);

    if (loadErr) {
      console.error('order load error', loadErr);
      return json({ error: 'Could not load order' }, 500);
    }
    const order = orders?.[0];
    if (!order) return json({ error: 'Order not found' }, 404);
    if (order.user_id !== user.id) return json({ error: 'Not your order' }, 403);

    if (order.status === 'fulfilled' || order.status === 'delivered') {
      return json({ ok: true, already_fulfilled: true, order });
    }
    if (order.status === 'cancelled') {
      return json({ error: 'This order was cancelled' }, 400);
    }

    // --- Mark paid (only transition a client may ever trigger, and only test) --
    const { data: updated, error: payErr } = await admin
      .from('orders')
      .update({
        status: 'payment_processing',
        payment_verified_at: new Date().toISOString(),
        payment_method: 'test',
        payment_transaction_id: `TEST_${orderId}_${Date.now()}`,
      })
      .eq('id', orderId)
      .eq('user_id', user.id)
      .in('status', ['pending_payment', 'payment_processing', 'payment_failed'])
      .select()
      .single();

    if (payErr || !updated) {
      console.error('payment update error', payErr);
      return json({ error: 'Could not confirm payment' }, 500);
    }

    // --- Fulfill (server-side, unlocks contacts) -----------------------------
    const { data: result, error: fulfillErr } = await admin.rpc('fulfill_order', {
      p_order_id: orderId,
    });
    if (fulfillErr) {
      console.error('fulfill error', fulfillErr);
      return json(
        { error: 'Payment accepted but fulfillment failed. Contact support.', order_id: orderId },
        500,
      );
    }

    const { data: finalOrder } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single();

    return json({ ok: true, order: finalOrder, fulfillment: result });
  } catch (err) {
    console.error('confirm-payment unexpected error', err);
    return json({ error: 'Unexpected server error' }, 500);
  }
});

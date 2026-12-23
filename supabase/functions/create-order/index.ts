import { json, requireUser, adminClient } from '../_shared/http.ts';

/**
 * CREATE-ORDER
 * Authenticated. Creates a PENDING order with server-computed pricing.
 *
 * The client can never set the price: pricing_tiers + the enforce_order_pricing
 * trigger decide the amount. The client also cannot mark it paid.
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

  const { user, error: authError } = await requireUser(req);
  if (authError) return authError;

  try {
    const body = await req.json();

    const leadCount = Number(body?.lead_count);
    const category =
      typeof body?.category === 'string' && body.category.trim() !== ''
        ? body.category.trim()
        : null;
    const polygon = body?.polygon_geojson ?? null;
    const paymentMethod = ['jazzcash', 'easypaisa', 'stripe', 'safepay', 'test'].includes(
      body?.payment_method,
    )
      ? body.payment_method
      : 'test';

    if (!Number.isFinite(leadCount) || leadCount < 1 || leadCount > 100000) {
      return json({ error: 'lead_count must be between 1 and 100,000' }, 400);
    }
    if (leadCount !== Math.floor(leadCount)) {
      return json({ error: 'lead_count must be a whole number' }, 400);
    }

    const admin = await adminClient();

    // --- Server-side availability check -------------------------------------
    const { data: available, error: availErr } = await admin.rpc(
      'count_available_leads',
      { p_category: category, p_geojson: polygon },
    );
    if (availErr) {
      console.error('availability error', availErr);
      return json({ error: 'Could not verify lead availability' }, 500);
    }
    if (Number(available) < leadCount) {
      return json(
        {
          error: `Only ${Number(available).toLocaleString()} leads match this selection. Reduce your order or widen the area.`,
          available: Number(available),
        },
        409,
      );
    }

    // --- Server-side price quote --------------------------------------------
    const { data: price, error: priceErr } = await admin.rpc(
      'calculate_order_price',
      { p_lead_count: leadCount },
    );
    if (priceErr) {
      console.error('pricing error', priceErr);
      return json({ error: 'Could not calculate price' }, 500);
    }

    // --- Create the pending order -------------------------------------------
    const { data: order, error: insertErr } = await admin
      .from('orders')
      .insert({
        user_id: user.id,
        order_type: 'instant',
        status: 'pending_payment',
        polygon_geojson: polygon,
        filters_applied: { category: category ?? 'All Categories' },
        requested_leads: leadCount,
        total_leads: leadCount,
        payment_method: paymentMethod,
      })
      .select()
      .single();

    if (insertErr) {
      console.error('order insert error', insertErr);
      return json({ error: 'Could not create order' }, 500);
    }

    return json({
      ok: true,
      order,
      quoted_price_pkr: Number(price),
      available: Number(available),
    });
  } catch (err) {
    console.error('create-order unexpected error', err);
    return json({ error: 'Unexpected server error' }, 500);
  }
});

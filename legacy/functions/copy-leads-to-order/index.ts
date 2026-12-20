// supabase/functions/copy-leads-to-order/index.ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { orderId } = await req.json();

    if (!orderId) {
      return new Response(JSON.stringify({ error: 'orderId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const platformUrl = Deno.env.get('VITE_SUPABASE_PLATFORM_URL')!;
    const platformServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const leadsUrl = Deno.env.get('VITE_SUPABASE_LEADS_URL')!;
    const leadsServiceKey = Deno.env.get('SUPABASE_LEADS_SERVICE_ROLE_KEY') || Deno.env.get('VITE_SUPABASE_LEADS_ANON_KEY')!;

    const supabasePlatform = createClient(platformUrl, platformServiceKey);
    const supabaseLeads = createClient(leadsUrl, leadsServiceKey);

    // 1. Fetch Order Details from Platform DB
    const { data: order, error: orderErr } = await supabasePlatform
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single();

    if (orderErr || !order) {
      throw new Error(`Order not found: ${orderErr?.message}`);
    }

    const filters = order.filters_applied || {};
    const mainCategory = filters.category;

    // 2. Query Leads DB for matching records (including sensitive phone/email/contacts)
    let query = supabaseLeads
      .from('leads')
      .select('*, contacts(*)');

    if (mainCategory && mainCategory !== 'All') {
      query = query.eq('main_category', mainCategory);
    }

    if (order.total_leads && order.total_leads > 0) {
      query = query.limit(order.total_leads);
    } else {
      query = query.limit(100);
    }

    const { data: leads, error: leadsErr } = await query;

    if (leadsErr) {
      throw new Error(`Error fetching leads from DB B: ${leadsErr.message}`);
    }

    // 3. Prepare order_leads snapshot inserts for Platform DB
    const orderLeadsPayload = (leads || []).map((lead) => ({
      order_id: orderId,
      lead_snapshot: lead,
    }));

    if (orderLeadsPayload.length > 0) {
      const { error: insertErr } = await supabasePlatform
        .from('order_leads')
        .insert(orderLeadsPayload);

      if (insertErr) {
        throw new Error(`Failed to copy leads to order_leads: ${insertErr.message}`);
      }
    }

    // 4. Mark Order status as delivered
    await supabasePlatform
      .from('orders')
      .update({
        status: 'delivered',
        delivered_at: new Date().toISOString(),
      })
      .eq('id', orderId);

    return new Response(
      JSON.stringify({
        status: 'success',
        copiedLeadsCount: orderLeadsPayload.length,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

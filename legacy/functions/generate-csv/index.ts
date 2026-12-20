// supabase/functions/generate-csv/index.ts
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
    const platformAnonKey = Deno.env.get('VITE_SUPABASE_PLATFORM_ANON_KEY')!;

    // Client using authorization header from user request
    const authHeader = req.headers.get('Authorization')!;
    const supabase = createClient(platformUrl, platformAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: orderLeads, error } = await supabase
      .from('order_leads')
      .select('lead_snapshot')
      .eq('order_id', orderId);

    if (error || !orderLeads) {
      throw new Error(`Failed to fetch order leads: ${error?.message}`);
    }

    // Convert lead snapshots to CSV
    const headers = ['ID', 'Name', 'Category', 'Phone', 'Email', 'Website', 'Address', 'Rating', 'Reviews', 'LinkedIn'];
    const rows = orderLeads.map((item: any) => {
      const snap = item.lead_snapshot || {};
      return [
        snap.place_id || snap.id || '',
        `"${(snap.name || '').replace(/"/g, '""')}"`,
        `"${(snap.main_category || '').replace(/"/g, '""')}"`,
        `"${(snap.phone || '').replace(/"/g, '""')}"`,
        `"${(snap.email || '').replace(/"/g, '""')}"`,
        `"${(snap.website || '').replace(/"/g, '""')}"`,
        `"${(snap.address || '').replace(/"/g, '""')}"`,
        snap.rating || '',
        snap.reviews || '',
        `"${(snap.linkedin || '').replace(/"/g, '""')}"`,
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');

    return new Response(csvContent, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="LAAS_Order_${orderId}_Leads.csv"`,
      },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

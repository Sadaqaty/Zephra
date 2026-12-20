// supabase/functions/jazzcash-webhook/index.ts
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
    let params: Record<string, string> = {};

    if (req.headers.get('content-type')?.includes('application/x-www-form-urlencoded')) {
      const formData = await req.formData();
      params = Object.fromEntries(formData.entries()) as Record<string, string>;
    } else {
      params = await req.json();
    }

    const responseCode = params.pp_ResponseCode;
    const responseMessage = params.pp_ResponseMessage || 'Transaction Processed';
    const txnRefNo = params.pp_TxnRefNo;

    // Extract Order ID from pp_BillReference or pp_TxnRefNo (e.g. ORDER_123_16928372)
    let orderId: string | null = null;
    if (params.pp_BillReference) {
      orderId = params.pp_BillReference.replace('ORDER_', '');
    } else if (txnRefNo) {
      const match = txnRefNo.match(/ORDER_(\d+)/);
      if (match) orderId = match[1];
    }

    if (!orderId) {
      return new Response('Invalid Transaction Reference', { status: 400, headers: corsHeaders });
    }

    const platformUrl = Deno.env.get('VITE_SUPABASE_PLATFORM_URL')!;
    const platformServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const supabasePlatform = createClient(platformUrl, platformServiceKey);

    if (responseCode === '000') {
      // 1. Update Order Status to Fulfilled
      await supabasePlatform
        .from('orders')
        .update({
          status: 'fulfilled',
          payment_transaction_id: txnRefNo,
          payment_verified_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      // 2. Invoke lead copying logic from DB B -> DB A
      const copyFunctionUrl = `${platformUrl}/functions/v1/copy-leads-to-order`;
      await fetch(copyFunctionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${platformServiceKey}`,
        },
        body: JSON.stringify({ orderId: parseInt(orderId, 10) }),
      });

      return new Response(JSON.stringify({ status: 'success', message: 'Order fulfilled automatically' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } else {
      // Mark as payment failed
      await supabasePlatform
        .from('orders')
        .update({
          status: 'payment_failed',
        })
        .eq('id', orderId);

      return new Response(JSON.stringify({ status: 'failed', message: responseMessage }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

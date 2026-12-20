// supabase/functions/stripe-webhook/index.ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@12.0.0?target=deno';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const stripeSecretKey = Deno.env.get('STRIPE_SECRET_KEY') || '';
  const stripeWebhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET') || '';

  const stripe = new Stripe(stripeSecretKey, {
    apiVersion: '2022-11-15',
    httpClient: Stripe.createFetchHttpClient(),
  });

  try {
    const signature = req.headers.get('stripe-signature');
    const body = await req.text();

    let event;
    if (stripeWebhookSecret && signature) {
      event = await stripe.webhooks.constructEventAsync(body, signature, stripeWebhookSecret);
    } else {
      event = JSON.parse(body);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const orderId = session.metadata?.order_id;

      if (orderId) {
        const platformUrl = Deno.env.get('VITE_SUPABASE_PLATFORM_URL')!;
        const platformServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
        const supabasePlatform = createClient(platformUrl, platformServiceKey);

        // Update Order to fulfilled
        await supabasePlatform
          .from('orders')
          .update({
            status: 'fulfilled',
            payment_transaction_id: session.id,
            payment_verified_at: new Date().toISOString(),
          })
          .eq('id', orderId);

        // Copy leads from DB B to DB A
        const copyFunctionUrl = `${platformUrl}/functions/v1/copy-leads-to-order`;
        await fetch(copyFunctionUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${platformServiceKey}`,
          },
          body: JSON.stringify({ orderId: parseInt(orderId, 10) }),
        });
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

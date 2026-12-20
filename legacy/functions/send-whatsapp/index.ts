// supabase/functions/send-whatsapp/index.ts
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
    const { orderId, recipientPhone } = await req.json();

    if (!orderId || !recipientPhone) {
      return new Response(JSON.stringify({ error: 'orderId and recipientPhone are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID') || '';
    const authToken = Deno.env.get('TWILIO_AUTH_TOKEN') || '';
    const fromWhatsapp = Deno.env.get('TWILIO_WHATSAPP_FROM') || '+14155238886';
    const appUrl = Deno.env.get('APP_URL') || 'https://laas-platform.com';

    const messageBody = `🎉 Your LAAS Lead Order #${orderId} has been fulfilled and delivered!\n\nAccess your verified contact records, phones, and email lists now in your dashboard: ${appUrl}/dashboard\n\nThank you for choosing Leads as a Service (LAAS)!`;

    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;

    const bodyData = new URLSearchParams({
      From: `whatsapp:${fromWhatsapp}`,
      To: `whatsapp:${recipientPhone.startsWith('+') ? recipientPhone : '+' + recipientPhone}`,
      Body: messageBody,
    });

    const response = await fetch(twilioUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': 'Basic ' + btoa(`${accountSid}:${authToken}`),
      },
      body: bodyData.toString(),
    });

    const result = await response.json();

    return new Response(JSON.stringify({ status: 'sent', result }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

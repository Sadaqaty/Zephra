// supabase/functions/jazzcash-init/index.ts
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { crypto } from 'https://deno.land/std@0.177.0/crypto/mod.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function generateSecureHash(params: Record<string, string>, integritySalt: string): Promise<string> {
  // 1. Sort parameters alphabetically by key, ignoring empty values and pp_SecureHash
  const sortedKeys = Object.keys(params)
    .filter((key) => params[key] !== '' && key !== 'pp_SecureHash')
    .sort();

  // 2. Concatenate values separated by &
  const sortedValues = sortedKeys.map((key) => params[key]);
  const dataToHash = [integritySalt, ...sortedValues].join('&');

  // 3. Generate HMAC SHA256
  const encoder = new TextEncoder();
  const keyData = encoder.encode(integritySalt);
  const messageData = encoder.encode(dataToHash);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
  const hashArray = Array.from(new Uint8Array(signature));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).toUpperCase();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { orderId, totalPricePkr } = await req.json();

    if (!orderId || !totalPricePkr) {
      return new Response(JSON.stringify({ error: 'orderId and totalPricePkr are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const merchantId = Deno.env.get('JAZZCASH_MERCHANT_ID') || 'Test00127801';
    const password = Deno.env.get('JAZZCASH_PASSWORD') || '000000000';
    const integritySalt = Deno.env.get('JAZZCASH_INTEGRITY_SALT') || 'your_salt_here';
    const paymentUrl = Deno.env.get('JAZZCASH_PAYMENT_URL') || 'https://sandbox.jazzcash.com.pk/ApplicationAPI/API/4.0/purchase/domwallettransactionviatoken';
    const appUrl = Deno.env.get('APP_URL') || 'http://localhost:5173';

    const txnRefNo = `ORDER_${orderId}_${Date.now()}`;
    const amount = Math.round(totalPricePkr * 100).toString(); // Convert to paisa/integer

    const payload: Record<string, string> = {
      pp_Version: '1.1',
      pp_TxnType: 'MWALLET',
      pp_Language: 'EN',
      pp_MerchantID: merchantId,
      pp_SubMerchantID: '',
      pp_Password: password,
      pp_BankID: 'TBANK',
      pp_ProductID: 'LEADS',
      pp_TxnRefNo: txnRefNo,
      pp_Amount: amount,
      pp_TxnCurrency: 'PKR',
      pp_TxnDateTime: new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14),
      pp_BillReference: `ORDER_${orderId}`,
      pp_Description: `Payment for Lead Order #${orderId}`,
      pp_TxnExpiryDateTime: new Date(Date.now() + 3600000).toISOString().replace(/[-:T.Z]/g, '').slice(0, 14),
      pp_ReturnURL: `${appUrl}/payment/callback`,
      pp_SecureHash: '',
    };

    payload.pp_SecureHash = await generateSecureHash(payload, integritySalt);

    return new Response(
      JSON.stringify({
        redirectUrl: paymentUrl,
        payload,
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

import { adminClient } from '../_shared/http.ts';
import {
  PENDING_RESPONSE_CODES,
  SUCCESS_RESPONSE_CODE,
  loadJazzCash,
  secureHashMatches,
  signFields,
  toPaisa,
} from '../_shared/jazzcash.ts';

/**
 * JAZZCASH-RETURN  (PUBLIC — deploy with `--no-verify-jwt`)
 *
 * JazzCash POSTs the signed result here as a top-level form navigation, so it
 * cannot carry an Authorization header. Authenticity comes from the HMAC instead:
 * a forged POST cannot produce a valid pp_SecureHash without the Integrity Salt.
 *
 * This is the ONLY code path in live mode that may mark an order paid. It:
 *   1. verifies the signature (constant-time, case-insensitive)
 *   2. matches the order from ppmpf_1 / pp_BillReference
 *   3. re-checks amount and currency against the server-computed total
 *   4. writes the payment fields and calls fulfill_order (service-role only)
 * then answers with a small HTML page that bounces the buyer into the app.
 *
 * Deploy with:
 *   npx supabase functions deploy jazzcash-return --no-verify-jwt
 */
Deno.serve(async (req) => {
  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '');

  // A GET means someone opened the URL by hand — there is nothing to verify.
  if (req.method === 'GET') return redirect(`${appUrl}/vault`);
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const creds = loadJazzCash();
  if (!creds) {
    console.error('jazzcash-return: credentials not configured');
    return redirect(`${appUrl}/vault?payment=error`);
  }

  // --- Parse the gateway's form post ---------------------------------------
  let fields: Record<string, string> = {};
  try {
    const contentType = req.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      form.forEach((value, key) => (fields[key] = String(value)));
    } else {
      const text = await req.text();
      fields = Object.fromEntries(new URLSearchParams(text));
    }
  } catch (err) {
    console.error('jazzcash-return: could not parse body', err);
    return new Response('Bad request', { status: 400 });
  }

  // --- 1. Signature ---------------------------------------------------------
  const received = fields.pp_SecureHash ?? '';
  const expected = await signFields(fields, creds.salt);
  if (!secureHashMatches(received, expected)) {
    // Do NOT redirect as success: an unsigned claim must never look like a payment.
    console.error('jazzcash-return: secure hash mismatch', {
      txn: fields.pp_TxnRefNo,
      code: fields.pp_ResponseCode,
    });
    return new Response('Invalid signature', { status: 403 });
  }

  // --- 2. Identify the order ------------------------------------------------
  const orderId = Number(
    fields.ppmpf_1 || String(fields.pp_BillReference ?? '').replace(/^order_/, ''),
  );
  if (!Number.isFinite(orderId) || orderId < 1) {
    console.error('jazzcash-return: no order id in payload', { txn: fields.pp_TxnRefNo });
    return redirect(`${appUrl}/vault?payment=error`);
  }

  try {
    const admin = await adminClient();
    const { data: orders, error: loadErr } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .limit(1);

    if (loadErr) {
      console.error('jazzcash-return: order load error', loadErr);
      return redirect(`${appUrl}/vault?payment=error&order=${orderId}`);
    }
    const order = orders?.[0];
    if (!order) return redirect(`${appUrl}/vault?payment=error`);

    // --- Idempotency: a duplicate post must not double-fulfil ----------------
    if (order.status === 'fulfilled' || order.status === 'delivered') {
      return redirect(`${appUrl}/vault?payment=success&order=${orderId}`);
    }
    if (order.status === 'cancelled') {
      return redirect(`${appUrl}/vault?payment=failed&order=${orderId}&code=112`);
    }

    // --- 3. Amount and currency --------------------------------------------
    const expectedPaisa = toPaisa(Number(order.total_price_pkr) || 0);
    const gotPaisa = Number(fields.pp_Amount);
    if (fields.pp_TxnCurrency !== 'PKR' || !Number.isFinite(gotPaisa) || gotPaisa !== expectedPaisa) {
      console.error('jazzcash-return: amount/currency mismatch', {
        order: orderId,
        expectedPaisa,
        gotPaisa: fields.pp_Amount,
        currency: fields.pp_TxnCurrency,
      });
      return redirect(`${appUrl}/vault?payment=error&order=${orderId}`);
    }

    const code = String(fields.pp_ResponseCode ?? '');

    // --- 4a. Success --------------------------------------------------------
    if (code === SUCCESS_RESPONSE_CODE) {
      const { error: payErr } = await admin
        .from('orders')
        .update({
          status: 'payment_processing',
          payment_verified_at: new Date().toISOString(),
          payment_method: 'jazzcash',
          // Prefer the gateway's Retrieval Reference Number; fall back to the
          // reference we generated so the attempt is always traceable.
          payment_transaction_id:
            fields.pp_RetreivalReferenceNo || fields.pp_TxnRefNo || order.payment_transaction_id,
        })
        .eq('id', orderId)
        .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);

      if (payErr) {
        console.error('jazzcash-return: could not record payment', payErr);
        // Money WAS taken — never report this as a failed payment.
        return redirect(`${appUrl}/vault?payment=error&order=${orderId}`);
      }

      const { data: fulfillment, error: fulfillErr } = await admin.rpc('fulfill_order', {
        p_order_id: orderId,
      });

      if (fulfillErr) {
        // Payment is recorded; provisioning failed and must be retried by hand.
        console.error('jazzcash-return: fulfillment failed after payment', fulfillErr);
        return redirect(`${appUrl}/vault?payment=error&order=${orderId}`);
      }

      console.log('jazzcash-return: fulfilled', {
        order: orderId,
        rrn: fields.pp_RetreivalReferenceNo,
        delivered: (fulfillment as any)?.delivered,
      });
      return redirect(`${appUrl}/vault?payment=success&order=${orderId}`);
    }

    // --- 4b. Not final yet (voucher / awaiting MPIN) ------------------------
    if (PENDING_RESPONSE_CODES.has(code)) {
      await admin
        .from('orders')
        .update({ status: 'payment_processing' })
        .eq('id', orderId)
        .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);
      return redirect(`${appUrl}/vault?payment=pending&order=${orderId}`);
    }

    // --- 4c. Declined / cancelled / expired ---------------------------------
    await admin
      .from('orders')
      .update({ status: 'payment_failed' })
      .eq('id', orderId)
      .in('status', ['pending_payment', 'payment_processing', 'payment_failed']);

    return redirect(`${appUrl}/vault?payment=failed&order=${orderId}&code=${encodeURIComponent(code)}`);
  } catch (err) {
    console.error('jazzcash-return unexpected error', err);
    return redirect(`${appUrl}/vault?payment=error&order=${orderId}`);
  }
});

/**
 * Answers the gateway's browser post with a redirect into the SPA.
 * Both a meta refresh and a script fallback: the buyer always lands somewhere
 * sensible even if one of them is stripped.
 */
function redirect(target: string): Response {
  const safe = target
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>Returning to Zephra…</title>
<meta http-equiv="refresh" content="0;url=${safe}">
<style>body{background:#0b0d12;color:#9199a6;font:15px/1.6 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}a{color:#d99b38}</style>
</head>
<body>
<p>Returning to Zephra… <a href="${safe}">continue</a></p>
<script>location.replace(${JSON.stringify(target)});</script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

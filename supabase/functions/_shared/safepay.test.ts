/**
 * Unit tests for _shared/safepay.ts — run with:
 *   deno test --allow-env supabase/functions/_shared/safepay.test.ts
 *
 * The webhook vector is independent of this code: it was produced with
 *   printf '%s' '<body>' | openssl dgst -sha512 -hmac "<secret>"
 * so a bug in signWebhook cannot make the test pass.
 */
import {
  buildCheckoutUrl,
  createPassportToken,
  createPaymentSession,
  fetchTracker,
  loadSafepay,
  signatureMatches,
  signWebhook,
  toPaisa,
} from './safepay.ts';

const realFetch = globalThis.fetch;

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = (async (input: any, init?: any) =>
    handler(String(input), init)) as typeof fetch;
}

function withEnv(vars: Record<string, string | null>, fn: () => void | Promise<void>) {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = Deno.env.get(k);
    if (v === null) Deno.env.delete(k);
    else Deno.env.set(k, v);
  }
  return (async () => {
    try {
      await fn();
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) Deno.env.delete(k);
        else Deno.env.set(k, v);
      }
    }
  })();
}

const ALL_KEYS = {
  SAFEPAY_API_KEY: 'sec_test-key',
  SAFEPAY_SECRET_KEY: 'sk_test-secret',
  SAFEPAY_WEBHOOK_SECRET: 'whsec_test',
  SAFEPAY_ENV: null,
};

/* ------------------------------------------------------------------ */
/* loadSafepay                                                         */
/* ------------------------------------------------------------------ */

Deno.test('loadSafepay returns null when keys are missing', async () => {
  await withEnv(
    { SAFEPAY_API_KEY: null, SAFEPAY_SECRET_KEY: null, SAFEPAY_WEBHOOK_SECRET: null },
    () => {
      if (loadSafepay() !== null) throw new Error('expected null with no keys');
    },
  );
  await withEnv({ SAFEPAY_API_KEY: 'sec_x', SAFEPAY_SECRET_KEY: null }, () => {
    if (loadSafepay() !== null) throw new Error('expected null without secret key');
  });
});

Deno.test('loadSafepay defaults to sandbox hosts', async () => {
  await withEnv(ALL_KEYS, () => {
    const c = loadSafepay()!;
    if (!c) throw new Error('expected credentials');
    if (c.environment !== 'sandbox') throw new Error(`env: ${c.environment}`);
    if (c.apiHost !== 'https://sandbox.api.getsafepay.com') throw new Error(c.apiHost);
    if (c.checkoutHost !== 'https://sandbox.api.getsafepay.com/embedded/') {
      throw new Error(c.checkoutHost);
    }
    if (c.webhookSecret !== 'whsec_test') throw new Error('webhook secret not read');
    if (c.apiKey !== 'sec_test-key' || c.secretKey !== 'sk_test-secret') {
      throw new Error('keys not read');
    }
  });
});

Deno.test('loadSafepay production uses api.getsafepay.com but getsafepay.com checkout', async () => {
  await withEnv({ ...ALL_KEYS, SAFEPAY_ENV: 'production' }, () => {
    const c = loadSafepay()!;
    if (c.apiHost !== 'https://api.getsafepay.com') throw new Error(c.apiHost);
    // Deliberately NOT api.getsafepay.com — matches the SDK hostUrls map.
    if (c.checkoutHost !== 'https://getsafepay.com/embedded/') throw new Error(c.checkoutHost);
    if (c.environment !== 'production') throw new Error(c.environment);
  });
});

Deno.test('loadSafepay tolerates a missing webhook secret', async () => {
  await withEnv({ ...ALL_KEYS, SAFEPAY_WEBHOOK_SECRET: null }, () => {
    const c = loadSafepay()!;
    if (c.webhookSecret !== null) throw new Error('expected null webhook secret');
    if (!c.apiKey) throw new Error('checkout creds should still load');
  });
});

/* ------------------------------------------------------------------ */
/* buildCheckoutUrl                                                    */
/* ------------------------------------------------------------------ */

Deno.test('buildCheckoutUrl matches the official SDK format (sandbox)', async () => {
  await withEnv(ALL_KEYS, () => {
    const c = loadSafepay()!;
    const url = buildCheckoutUrl(c, {
      tracker: 'track_4f7d7e2d',
      tbt: 'xnTyRgITVcHlyeKT2cf59',
      redirectUrl: 'https://zephra.fixarestudio.com/vault',
      cancelUrl: 'https://zephra.fixarestudio.com/vault',
    });
    const expected =
      'https://sandbox.api.getsafepay.com/embedded/' +
      '?environment=sandbox' +
      '&tracker=track_4f7d7e2d' +
      '&tbt=xnTyRgITVcHlyeKT2cf59' +
      '&source=hosted' +
      '&redirect_url=https%3A%2F%2Fzephra.fixarestudio.com%2Fvault' +
      '&cancel_url=https%3A%2F%2Fzephra.fixarestudio.com%2Fvault';
    if (url !== expected) throw new Error(`got ${url}`);
  });
});

Deno.test('buildCheckoutUrl uses environment=production on the live host', async () => {
  await withEnv({ ...ALL_KEYS, SAFEPAY_ENV: 'production' }, () => {
    const c = loadSafepay()!;
    const url = buildCheckoutUrl(c, {
      tracker: 't1',
      tbt: 'b1',
      redirectUrl: 'https://x/vault',
      cancelUrl: 'https://x/vault',
    });
    if (!url.startsWith('https://getsafepay.com/embedded/?environment=production&tracker=t1')) {
      throw new Error(url);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Webhook signatures                                                  */
/* ------------------------------------------------------------------ */

const VECTOR_BODY =
  '{"type":"payment.succeeded","data":{"tracker":"track_abc","amount":45000}}';
const VECTOR_SECRET = 'test_webhook_secret_123';
const VECTOR_HEX =
  '87bf7b4627b5bed994dc7b648d8a2cbb1c1e6ad68bfdb8b4a42380fea0c15e07f0e0e1a6dc6aa4fe8b68681ea08098439b75dc17e7d56372e461ab761e17d459';

Deno.test('signWebhook matches the openssl reference vector', async () => {
  const sig = await signWebhook(VECTOR_BODY, VECTOR_SECRET);
  if (sig !== VECTOR_HEX) throw new Error(`got ${sig}`);
});

Deno.test('signatureMatches accepts the vector (and its uppercase form)', async () => {
  if (!(await signatureMatches(VECTOR_HEX, VECTOR_HEX))) throw new Error('lowercase rejected');
  if (!signatureMatches(VECTOR_HEX.toUpperCase(), VECTOR_HEX)) throw new Error('uppercase rejected');
  if (!signatureMatches(` ${VECTOR_HEX}\n`, VECTOR_HEX)) throw new Error('whitespace rejected');
});

Deno.test('signatureMatches rejects tampering, wrong keys, and junk', async () => {
  const forged = VECTOR_BODY.replace('45000', '45001'); // amount changed
  const forgedSig = await signWebhook(forged, VECTOR_SECRET);
  if (signatureMatches(forgedSig, VECTOR_HEX)) throw new Error('tampered body accepted');
  if (signatureMatches(forgedSig, VECTOR_HEX)) throw new Error('unreachable');

  const wrongKey = await signWebhook(VECTOR_BODY, 'other-secret');
  if (signatureMatches(wrongKey, VECTOR_HEX)) throw new Error('wrong key accepted');

  if (signatureMatches('', VECTOR_HEX)) throw new Error('empty accepted');
  if (signatureMatches('deadbeef', VECTOR_HEX)) throw new Error('short accepted');
  if (signatureMatches('zz', 'zz'.replace('z', 'a'))) throw new Error('junk accepted');
});

/* ------------------------------------------------------------------ */
/* Money                                                               */
/* ------------------------------------------------------------------ */

Deno.test('toPaisa converts PKR to the lowest denomination', () => {
  const cases: Array<[number, number]> = [
    [100, 10000],
    [1, 100],
    [0.5, 50],
    [1234.567, 123457],
    [0, 0],
  ];
  for (const [pkr, paisa] of cases) {
    const got = toPaisa(pkr);
    if (got !== paisa) throw new Error(`${pkr} -> ${got}, want ${paisa}`);
  }
});

/* ------------------------------------------------------------------ */
/* API calls (stubbed fetch)                                           */
/* ------------------------------------------------------------------ */

const SESSION_OK = {
  data: {
    tracker: { token: 'track_abc123', state: 'TRACKER_STARTED' },
    capabilities: { CYBERSOURCE: true, RAAST: true },
  },
  status: { errors: [], message: 'success' },
};

Deno.test('createPaymentSession posts the documented body with the secret header', async () => {
  await withEnv(ALL_KEYS, async () => {
    const creds = loadSafepay()!;
    let seen: { url: string; init?: RequestInit } | null = null;
    stubFetch((url, init) => {
      seen = { url, init };
      return new Response(JSON.stringify(SESSION_OK), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    try {
      const session = await createPaymentSession(creds, { amountMinor: 45000, orderId: 6 });
      if (session.tracker !== 'track_abc123') throw new Error(session.tracker);
      if (session.capabilities.RAAST !== true) throw new Error('capabilities lost');

      const s = seen as any;
      if (s.url !== 'https://sandbox.api.getsafepay.com/order/payments/v3/') throw new Error(s.url);
      if (s.init.method !== 'POST') throw new Error('method');
      const headers = s.init.headers as Record<string, string>;
      if (headers['X-SFPY-MERCHANT-SECRET'] !== 'sk_test-secret') throw new Error('auth header');

      const body = JSON.parse(String(s.init.body));
      if (body.merchant_api_key !== 'sec_test-key') throw new Error('api key');
      if (body.amount !== 45000) throw new Error(`amount ${body.amount}`);
      if (body.currency !== 'PKR') throw new Error('currency');
      if (body.mode !== 'payment' || body.intent !== 'CYBERSOURCE') throw new Error('mode/intent');
      if (body.metadata?.order_id !== '6' || body.metadata?.source !== 'hosted') {
        throw new Error('metadata');
      }
      if (body.include_fees !== false) throw new Error('include_fees');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

Deno.test('createPaymentSession surfaces Safepay status errors', async () => {
  await withEnv(ALL_KEYS, async () => {
    const creds = loadSafepay()!;
    stubFetch(() =>
      new Response(
        JSON.stringify({ status: { errors: ['invalid api key'], message: 'error' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ));
    try {
      let threw = '';
      try {
        await createPaymentSession(creds, { amountMinor: 100, orderId: 1 });
      } catch (err) {
        threw = (err as Error).message;
      }
      if (!threw.includes('invalid api key')) throw new Error(`got: ${threw}`);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

Deno.test('createPaymentSession rejects a response with no tracker', async () => {
  await withEnv(ALL_KEYS, async () => {
    const creds = loadSafepay()!;
    stubFetch(() =>
      new Response(JSON.stringify({ data: {}, status: { errors: [], message: 'success' } }), {
        status: 200,
      }));
    try {
      let threw = '';
      try {
        await createPaymentSession(creds, { amountMinor: 100, orderId: 1 });
      } catch (err) {
        threw = (err as Error).message;
      }
      if (!threw.includes('tracker')) throw new Error(`got: ${threw}`);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

Deno.test('createPassportToken returns the raw data token', async () => {
  await withEnv(ALL_KEYS, async () => {
    const creds = loadSafepay()!;
    let seenUrl = '';
    stubFetch((url, init) => {
      seenUrl = url;
      if ((init?.headers as Record<string, string>)['X-SFPY-MERCHANT-SECRET'] !== 'sk_test-secret') {
        throw new Error('missing auth header');
      }
      return new Response(JSON.stringify({ data: 'xnTyRgITVcHlyeKT2cf59' }), { status: 200 });
    });
    try {
      const tbt = await createPassportToken(creds);
      if (tbt !== 'xnTyRgITVcHlyeKT2cf59') throw new Error(tbt);
      if (seenUrl !== 'https://sandbox.api.getsafepay.com/client/passport/v1/token') {
        throw new Error(seenUrl);
      }
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

Deno.test('fetchTracker extracts state, amount and currency', async () => {
  await withEnv(ALL_KEYS, async () => {
    const creds = loadSafepay()!;
    stubFetch((url) => {
      if (!url.endsWith('/reporter/api/v1/payments/track_abc')) throw new Error(url);
      return new Response(
        JSON.stringify({
          data: {
            tracker: {
              token: 'track_abc',
              state: 'TRACKER_ENDED',
              purchase_totals: { quote_amount: { currency: 'PKR', amount: 45000 } },
            },
          },
          status: { errors: [], message: 'success' },
        }),
        { status: 200 },
      );
    });
    try {
      const s = await fetchTracker(creds, 'track_abc');
      if (!s) throw new Error('null');
      if (s.state !== 'TRACKER_ENDED') throw new Error(s.state);
      if (s.amount !== 45000 || s.currency !== 'PKR') throw new Error(`${s.amount} ${s.currency}`);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

Deno.test('fetchTracker returns null on HTTP errors and malformed bodies', async () => {
  await withEnv(ALL_KEYS, async () => {
    const creds = loadSafepay()!;
    try {
      stubFetch(() => new Response('not found', { status: 404 }));
      if (await fetchTracker(creds, 'bogus')) throw new Error('404 should be null');

      stubFetch(() => new Response('{"data":{},"status":{"message":"success"}}', { status: 200 }));
      if (await fetchTracker(creds, 'bogus')) throw new Error('missing tracker should be null');

      stubFetch(() => new Response('not json', { status: 200 }));
      if (await fetchTracker(creds, 'bogus')) throw new Error('non-JSON should be null');
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

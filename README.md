# Zephra — Geospatial Lead Intelligence

A geospatial B2B lead marketplace: explore 211k+ verified business records on a map,
order lead segments, draw **digital territory fences**, and get **email alerts** the
moment a new lead lands inside one of your fences.

---

## Security model (read this first)

The project originally shipped with **Row Level Security disabled** on `leads` and
`contacts`, meaning the public anon key could select, insert, update and delete every
record — including phone numbers, emails and LinkedIn profiles. That has been fixed by
`supabase/migrations/001_lockdown_sensitive_tables.sql`.

| Table | Client access |
|---|---|
| `leads`, `contacts` | **None.** Locked to `anon`/`authenticated`. Read only via masked RPCs (`get_leads_in_bounds`, `get_lead_categories`, `get_map_stats`, `count_leads_in_bounds`). |
| `profiles` | Own row only. Column-level grants prevent changing `id`, `email` or `role`. |
| `orders` | Own rows, `SELECT` + `INSERT` only. **No `UPDATE`/`DELETE` policy** — status transitions happen only through Edge Functions. Price is recomputed by a trigger on every write. |
| `order_leads` | `SELECT` own rows **and only when the parent order is fulfilled**. No client insert/update/delete. This is the only place unmasked contacts live. |
| `territories` | Strictly owner-only (`FOR ALL`), so rivals cannot enumerate your fences. |
| `lead_alerts` | Own rows, `SELECT` + `UPDATE` only. Written only by a server-side trigger. |

Additional guarantees:

- **No fake sessions.** The old "demo user" fallback was removed; if Supabase says you're
  not signed in, you are not signed in.
- **Server-side pricing.** `pricing_tiers` + the `enforce_order_pricing` trigger mean a
  client cannot set its own price or create a "paid" order.
- **Server-side fulfilment.** `fulfill_order()` is `REVOKE`d from `anon`/`authenticated`
  and callable only with the `service_role` key.

---

## Setup

> **Deploying to production?** See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the full
> guide — host choice (and which free hosts ban commercial use), GitHub push,
> Cloudflare Pages config, custom domain, and the post-deploy checklist.

### 1. Configure the frontend

```bash
cp .env.example .env
# then fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

### 2. Run the migrations (in order)

Migrations live in `supabase/migrations/` and are pushed as a set:

```bash
npx supabase db push --remote --yes
```

Applied migrations are tracked **by filename** — editing a file that has already
been pushed does nothing. To change production behaviour, add the next numbered
file (e.g. `046_my_change.sql`) and push again.

### 3. Deploy the Edge Functions

```bash
supabase login
supabase link --project-ref <your-project-ref>

supabase secrets set RESEND_API_KEY="re_..."
supabase secrets set RESEND_FROM="Zephra <alerts@yourdomain.com>"
supabase secrets set INGEST_SECRET="$(openssl rand -hex 32)"
supabase secrets set PAYMENT_MODE="test"
supabase secrets set APP_URL="https://zephra.fixarestudio.com"

supabase functions deploy create-order
supabase functions deploy confirm-payment
supabase functions deploy safepay-initiate
supabase functions deploy safepay-return --no-verify-jwt   # gateway posts here unauthenticated
supabase functions deploy jazzcash-initiate
supabase functions deploy jazzcash-return --no-verify-jwt   # gateway posts here unauthenticated
supabase functions deploy ingest-leads
supabase functions deploy send-territory-alerts
```

`safepay-return` is the public payment webhook — it authenticates payloads with
an HMAC signature (and a live tracker re-fetch) instead of a JWT. Going live with
real payments is covered in
[`DEPLOYMENT.md` §8.5](DEPLOYMENT.md).

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected
automatically — you never set them yourself.

> **Note:** the repo contains a `legacy/` folder holding the original dual-project
> migrations and Edge Functions. It is intentionally **outside** `supabase/` so it can
> never be pushed or deployed — see [`legacy/README.md`](legacy/README.md) for why
> (one of the old functions had no authentication at all).

### 4. Switch your ingestion pipeline to `ingest-leads`

Locking down `leads` will break any pipeline that currently writes using the **anon
key**. Point it at the new endpoint instead:

```bash
curl -X POST "$SUPABASE_URL/functions/v1/ingest-leads" \
  -H "Content-Type: application/json" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $SUPABASE_ANON_KEY" \
  -H "x-ingest-secret: $INGEST_SECRET" \
  -d '{"leads":[{"place_id":"abc:123","name":"Acme Ltd","latitude":"31.5","longitude":"74.3","standard_category":"IT Services"}]}'
```

> **Both** `Authorization` and `x-ingest-secret` are required. The function is deployed
> with `verify_jwt: true`, so the gateway rejects any request with no `Authorization`
> header (`UNAUTHORIZED_NO_AUTH_HEADER`) before your secret is ever inspected — any
> valid JWT works as the bearer (the anon key is fine); the secret is what authorizes
> the write.

Only the columns in `ALLOWED_COLUMNS` (`ingest-leads/index.ts`) are persisted —
anything else in a record is silently dropped, so use `standard_category`, not
`category`. Batches are capped at 2000 records per call. The endpoint upserts by
`place_id`, keeps `geom` in sync, matches new leads against every active territory,
and sends the resulting alert emails.

### 5. Verify the lockdown

After running migration 001, confirm the anon key is locked out:

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  -H "apikey: $VITE_SUPABASE_ANON_KEY" \
  "$VITE_SUPABASE_URL/rest/v1/leads?select=*&limit=1"
# expect: 401 or 403  (was 200 before)
```

---

## Feature tour

**Ordering leads** — Explorer → *Order Leads* tab. Pick a category and a volume; the count
and price come from `count_leads_in_bounds` and `pricing_tiers`. Checkout creates a real
`pending_payment` order via `create-order`, then `confirm-payment` verifies it and runs
`fulfill_order`, which copies the matching leads (plus their key contacts) into your vault.

**Digital fences** — Explorer → *Territories* tab → *Draw new fence*. Click the map to drop
posts, press **Finish**, name it, and save. A live counter shows how many leads sit inside
the shape while you draw. Fences are stored as PostGIS geography and rendered as polygons.

**Email alerts** — every new lead is point-in-polygon tested against active fences by a
database trigger. Matches land in `lead_alerts` as `pending`, and `send-territory-alerts`
batches them into one Resend email per territory. You can also press *Send now* in the
Territories tab to flush the queue manually before cron is configured.

---

## Commands

```bash
npm run dev      # start dev server (port 5173)
npm run build    # typecheck + production build to dist/
npm run lint     # typecheck only
```

## Payment modes

`PAYMENT_MODE=test` (default) lets `confirm-payment` verify an order for its owner —
useful for development, no gateway involved. Set `PAYMENT_MODE=live` and that
endpoint refuses; payments then run through the real gateway:

- **`safepay-initiate`** (authenticated) creates a payment session server-side and
  returns a hosted-checkout URL; the browser navigates there and the page leaves
  the SPA.
- **`safepay-return`** (public, deployed `--no-verify-jwt`) is the return leg: it
  handles both the browser redirect (re-fetching the tracker from Safepay's API)
  and the signed webhook (HMAC-SHA512 over the raw body), re-checks amount and
  currency, records the payment, and calls `fulfill_order` with the service-role
  key — the trusted-caller code path described above.
- **`jazzcash-initiate` / `jazzcash-return`** remain deployed as the alternative
  wallet integration (same pattern: signed form out, `pp_SecureHash`-verified
  result back).

Full setup — credentials, secrets, sandbox test, go-live checklist — is in
[`DEPLOYMENT.md` §8.5](DEPLOYMENT.md) (Safepay, the checkout's live path) and
[`DEPLOYMENT.md` §8](DEPLOYMENT.md) (JazzCash, the alternative).

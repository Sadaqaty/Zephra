# Deploying Zephra

The platform is three pieces. Only the first one needs a host you pick:

| Piece | Runs on | Where it lives |
|---|---|---|
| **Frontend** — Vite + React SPA, builds to static `dist/` | Your free host (this guide) | GitHub → Cloudflare Pages |
| **Backend** — Postgres, auth, Row Level Security, Edge Functions | Supabase (already hosted) | project `dgaceqexrazvnmcmazio` |
| **Ingestion pipeline** — writes new leads | Your own machine/cron | calls `ingest-leads`, unaffected by frontend hosting |

Everything the browser can reach is public by design: the anon key ships in the
bundle and is locked down by RLS (see README → *Security model*). The service-role
key and `INGEST_SECRET` never leave Supabase.

---

## 1. Which free host?

**Read this before picking one** — Zephra takes payments, which makes it a
commercial project, and two of the popular free hosts prohibit that:

| Host | Commercial use on free tier? | Verdict |
|---|---|---|
| **Cloudflare Pages** | **Yes** — no personal-use clause; static requests free & unlimited, 500 builds/month, no card required | ✅ **Recommended** |
| **Netlify Free** | **Yes**, but 300 credits/month shared across deploys + bandwidth (~20 production deploys *or* ~15 GB, whichever you spend them on) | ✅ Workable alternative |
| **Vercel Hobby** | **No** — Terms §4: "personal or non-commercial use" only; Vercel may disable a violating project without notice | ❌ Needs Pro ($20/mo) |
| **GitHub Pages** | **No** — terms exclude "online business, e-commerce site or SaaS" | ❌ Not suitable |

Source: host terms read December 2026. If a host's terms change, the rest of this
guide still applies to any static host that supports a SPA fallback rewrite.

The app never collects card numbers (payments are handled by the gateway — see the
checkout footer: *"Your card details are never sent to this app"*), so it stays
within Cloudflare's free-tier restriction on processing card data.

---

## 2. Prerequisites

- **Node 20** (the build uses `tsc && vite build`)
- **A GitHub account** and `git`
- **Supabase CLI** (`npm i -g supabase`) — only for backend changes
- Your Supabase env values: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
  (Supabase Dashboard → Project Settings → API)

---

## 3. Push the code to GitHub

The repo already has a `.gitignore` that excludes `.env`, `.env.local`,
`.env.secrets`, `dist/` and `node_modules/` — **verify before the first commit**
that no secret slips in:

```bash
cd LAAS
git status                    # .env* must NOT appear
git add -A
git commit -m "Zephra: rebrand, SEO, cleanup"
git branch -M main
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
```

> ⚠️ `.env.secrets` holds `RESEND_API_KEY`, `INGEST_SECRET` and the service-role
> material. It is gitignored — never force-add it (`git add -f`).

---

## 4. Backend on Supabase (once per environment)

Already done for the live project. For a **fresh** environment:

```bash
supabase login
supabase link --project-ref <your-project-ref>

npx supabase db push --remote --yes          # migrations 001–045, in filename order

npx supabase secrets set RESEND_API_KEY="re_..."
npx supabase secrets set RESEND_FROM="Zephra <alerts@yourdomain.com>"
npx supabase secrets set INGEST_SECRET="$(openssl rand -hex 32)"
npx supabase secrets set PAYMENT_MODE="test"          # "live" to require gateway webhooks
npx supabase secrets set APP_URL="https://zephra.fixarestudio.com"

npx supabase functions deploy create-order
npx supabase functions deploy confirm-payment
npx supabase functions deploy ingest-leads
npx supabase functions deploy send-territory-alerts
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected
automatically — never set them yourself. Then run the lockdown check in
README → *Setup §5*.

> The `legacy/` folder is intentionally **outside** `supabase/` so it can never be
> pushed or deployed.

---

## 5. Deploy the frontend to Cloudflare Pages

### Option A — dashboard (easiest)

1. Push to GitHub (step 3).
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Build settings (Vite is not always auto-detected):

   | Field | Value |
   |---|---|
   | Framework preset | **Vite** (or "None" and set manually) |
   | Build command | `npm run build` |
   | Build output directory | `dist` |
   | Root directory | *(leave blank)* |

4. **Environment variables** (build-time — add *before* the first deploy):

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | `<anon key>` |
   | `NODE_VERSION` | `20` |

5. **Deploy**. The first build takes ~1 min.

### Option B — CLI

```bash
npm i -g wrangler
wrangler pages project create zephra --production-branch=main
wrangler pages deploy dist --project-name=zephra
```

(Build locally first: `npm ci && npm run build`. For CI-style deploys, set the env
vars in the dashboard so the build can read them.)

### SPA rewrites and cache headers — already handled

Two files in `public/` are copied into `dist/` on every build and are picked up
automatically by Cloudflare Pages **and Netlify**:

- **`public/_redirects`** → `/* /index.html 200`. Without this, opening
  `https://zephra.fixarestudio.com/explorer` directly (or refreshing on `/vault`)
  returns a 404 instead of the app. Existing files are always served first, so
  `robots.txt`, `sitemap.xml` and images are unaffected.
- **`public/_headers`** → immutable caching for hashed `/assets/*`, no-cache for
  `index.html` so a redeploy is visible immediately.

> **Deploying on Vercel anyway?** It needs the Pro plan for a commercial site; if
> you have it, add a root `vercel.json`:
> ```json
> { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
> ```
> **GitHub Pages?** Its terms exclude business sites, and it has no rewrites —
> the usual workaround is a `404.html` that reloads the SPA, which is fragile.
> Not recommended here.

---

## 6. Custom domain `zephra.fixarestudio.com`

1. Cloudflare Pages → your project → **Custom domains** → *Set up a custom domain*.
2. Add a DNS record at your registrar:
   - **CNAME** `zephra` → `<project>.pages.dev` (or the A record Cloudflare shows)
   - Apex/root domain: use Cloudflare's own nameservers if the zone is already here.
3. SSL certificate is issued automatically (usually < 5 min).
4. Once it resolves, make sure everything points at the final domain:
   - `supabase secrets set APP_URL="https://zephra.fixarestudio.com" --yes`
     (alert emails link here — this was localhost before)
   - `index.html` canonical/OG/Twitter URLs and `public/robots.txt` +
     `public/sitemap.xml` already use `https://zephra.fixarestudio.com`.

---

## 7. Post-deploy verification

Run against the live URL:

```bash
DOMAIN=https://zephra.fixarestudio.com

curl -sI $DOMAIN/robots.txt | head -1          # 200
curl -s  $DOMAIN/sitemap.xml | grep -c "<loc>" # 2
curl -s  $DOMAIN/ | grep -o "<title>[^<]*"     # Zephra — ...
curl -s  $DOMAIN/ | grep -c "application/ld+json"   # 1
curl -sI $DOMAIN/og-image.png | head -1        # 200
curl -sI $DOMAIN/explorer | head -1            # 200 (SPA rewrite, not 404)
```

In the browser:

- [ ] `/` loads the landing page, no console errors
- [ ] Deep link `https://…/explorer` works on a hard refresh
- [ ] Sign in / sign out, and the signed-in routing (`/` → `/explorer`, Overview hidden)
- [ ] Mobile preview at 390×844
- [ ] Order flow end-to-end (test mode)
- [ ] A territory alert email arrives and its button opens **your domain** `/vault`
- [ ] Anon lockdown still holds (README → *Setup §5*: expects 401/403)
- [ ] `zephra-mark.png`/`zephra-tile.png` render in the navbar and footer

Finally, for SEO: add the property in **Google Search Console** and submit
`https://zephra.fixarestudio.com/sitemap.xml`. (Optional but useful: Bing Webmaster
Tools, which also feeds DuckDuckGo.)

---

## 8. Going live with JazzCash payments

> **Status:** the checkout's live path is now **Safepay — see §8.5.** This
> JazzCash integration stays in the codebase (both functions remain deployed
> and tested) as the alternative wallet path; the checkout UI no longer calls
> `jazzcash-initiate`, so the test recipe below needs the tile re-wired to it
> or a direct API call. Everything else here — portals, endpoints, signing —
> remains verified and correct.

Zephra already contains a complete JazzCash integration — two Edge Functions plus
the checkout hand-off. Nothing here touches card data: the buyer pays on JazzCash's
own hosted page and only a **signed** result comes back to us.

### How a live payment flows

1. The buyer picks **JazzCash** at checkout → `create-order` stores a
   `pending_payment` order. The amount is computed server-side from `pricing_tiers`
   (a DB trigger recomputes it on every write — the client can never set a price).
2. The browser calls **`jazzcash-initiate`** (authenticated). The server re-reads
   the order, converts `total_price_pkr` to paisa, builds the `pp_*` fields, signs
   them with HMAC-SHA256 (`pp_SecureHash`), stores the transaction reference, and
   returns the form.
3. The browser POSTs that form to JazzCash's hosted checkout — a real page
   navigation, so the SPA unloads here on purpose.
4. The buyer pays on JazzCash's domain (wallet, card, or OTC).
5. JazzCash POSTs the signed result to **`jazzcash-return`** — deployed with
   `--no-verify-jwt` because the gateway sends no auth header. Authenticity comes
   from the HMAC instead: a forged POST cannot produce a valid hash without the
   Integrity Salt.
6. The function verifies the signature (constant-time), matches the order,
   re-checks amount + currency, writes the payment fields, calls `fulfill_order`,
   and bounces the browser to `/vault?payment=…` where the vault shows the outcome.

`jazzcash-return` is the **only** code path that may mark an order paid in live
mode — exactly what README → *Payment modes* says a real webhook must do.

### Step 1 — Get merchant credentials

You need **three separate values** — they are *not* interchangeable:

| Secret | What it is |
|---|---|
| `JAZZCASH_MERCHANT_ID` | e.g. `MC12345` |
| `JAZZCASH_PASSWORD` | the integration password, **not** your portal login |
| `JAZZCASH_INTEGRITY_SALT` | the HMAC key that signs and verifies every message |

Sandbox and production each issue their own complete set — they never cross over.

> **Portal migration (2026):** JazzCash moved everything to
> `onlinepayments.jazzcash.com.pk`. The old `sandbox.jazzcash.com.pk`,
> `payments.jazzcash.com.pk` and `corporateonboarding.jazzcash.com.pk` are dead —
> all URLs below were verified live (HTTP + real form pages) when this was written.

**A. Sandbox credentials — free, self-serve, ~10 minutes:**

1. Register: **https://onlinepayments.jazzcash.com.pk/sandbox-frontend/register**
   (login: `…/sandbox-frontend/login`). Fields: name, username, **permanent email**
   — temporary/disposable mailboxes are rejected — phone, CNIC/passport, password.
   Confirm the link JazzCash emails you.
2. In the dashboard, open the **sandbox testing** section and enter your Return URL
   (Step 2's value) — the panel then shows your **Merchant ID, Password and
   Integrity Salt**.

**B. Live credentials — merchant onboarding with JazzCash:**

1. Apply through the official gateway form:
   **https://www.jazzcash.com.pk/business/accept-payments/payment-gateway**
   (fields: applicant, company, monthly volume, website URL, city, phone, email).
   Your existing JazzCash Business account is step one of this — Jazz already
   has your KYC.
2. Have ready: CNIC, NTN, registration proof, settlement-bank letter, and a live
   site with contact details + terms (`zephra.fixarestudio.com` qualifies).
3. They review → agree commercials (**get MDR / settlement days in writing**) →
   sign → you receive the live Merchant ID / Password / Integrity Salt plus the
   **integration PDF** (authoritative endpoint list for your account).
4. Human contact if the form stalls: **4444** (Jazz number) or WhatsApp
   **0325-4444786** — both listed on https://www.jazzcash.com.pk/contact-us.

**Reference docs** (the old doc host died with the migration):

- Official integration guide v4.2, archived:
  http://web.archive.org/web/20250725110933/https://sandbox.jazzcash.com.pk/SandboxDocumentation/Content/documentation/Payment%20Gateway%20Integration%20Guide%20for%20Merchants-v4.2.pdf
- Live OpenAPI spec for the payment platform (what our endpoint was verified
  against): https://onlinepayments.jazzcash.com.pk/payment-orchestrator/swagger/v1/swagger.json
- Community mirror of the sandbox docs (unofficial):
  https://jazzcash.alihamas.pk/docs

### Step 2 — Register the Return URL

In the portal (sandbox testing settings for A, merchant settings for B), add
exactly:

```
https://dgaceqexrazvnmcmazio.supabase.co/functions/v1/jazzcash-return
```

Every request also carries `pp_ReturnURL` pointing there. If your merchant settings
whitelist return URLs, the two must match **exactly** — same scheme, no trailing
slash. (If the portal exposes a separate IPN/notify URL field, point it at the same
endpoint — the function verifies any signed post identically.)

### Step 3 — Set the secrets

```bash
npx supabase secrets set \
  JAZZCASH_MERCHANT_ID="MC......" \
  JAZZCASH_PASSWORD="......" \
  JAZZCASH_INTEGRITY_SALT="......" \
  JAZZCASH_ENV="sandbox" \
  PAYMENT_MODE="test" \
  --yes
```

- `JAZZCASH_ENV` picks the endpoint: `sandbox` (default) or `live`. Both currently
  resolve to the same verified platform host
  (`onlinepayments.jazzcash.com.pk/payment-orchestrator`) — JazzCash consolidated
  the environments there — so the environment is enforced by which credential set
  you install. `JAZZCASH_ENDPOINT` overrides the URL outright if your integration
  PDF disagrees with the built-in value.
- Keep `PAYMENT_MODE=test` for now — step 5 flips it.
- Mirror the values in `.env.secrets` (gitignored) so you know what is set where.
  Never commit real credentials.
- Agent/CI mode requires `--yes`.

### Step 4 — Deploy the two functions

```bash
npx supabase functions deploy jazzcash-initiate --yes
npx supabase functions deploy jazzcash-return --no-verify-jwt --yes
```

`--no-verify-jwt` on the return leg is deliberate: Supabase's API gateway would
otherwise reject the browser post before our code ever runs. The HMAC check
replaces it, and is stronger (it authenticates the *payload*, not the transport).

### Step 5 — Test against the sandbox gateway

The gateway path only activates when `PAYMENT_MODE=live`, so sandbox testing means
**live mode + sandbox endpoint** — the combination below never touches real money:

```bash
npx supabase secrets set PAYMENT_MODE="live" JAZZCASH_ENV="sandbox" --yes
```

Then run a real checkout with JazzCash selected:

- [ ] The browser lands on `onlinepayments.jazzcash.com.pk/payment-orchestrator/…`
      (an old `sandbox.`/`payments.` host means a stale function build — redeploy).
      Sandbox and live now share one platform host, so the environment is
      distinguished by **credentials**, not hostname: the portal rejects the wrong
      set with an auth/hash error.
- [ ] Pay with the test wallet/card numbers listed in your Sandbox Developer Portal
- [ ] Return lands on `/vault` with the **green** "Payment received" banner, the
      order shows fulfilled, and a CSV downloads
- [ ] A declined payment → **red** banner with the JazzCash code, order
      `payment_failed`, no leads unlocked
- [ ] Re-opening the return URL (or pressing Back) does **not** double-fulfil —
      the update is guarded by status, so it is idempotent
- [ ] No errors in the function logs (Supabase dashboard → Edge Functions →
      `jazzcash-return`)

> **The checkout tile routes to Safepay (§8.5)** — the Test and Card buttons
> were removed before launch, so a buyer can never select an unimplemented
> method. This JazzCash flow is kept ready behind `jazzcash-initiate`; wire the
> tile back to it if you ever prefer JazzCash. Both modes share one switch:
> `PAYMENT_MODE=test` fulfils the order locally without a charge (the dev
> flow), `PAYMENT_MODE=live` hands off to the gateway.
>
> ⚠️ **Don't point real traffic at the site while `PAYMENT_MODE=test`** — every
> order would be fulfilled for free. Wait for live credentials (step 6), or use
> `PAYMENT_MODE=live` + `JAZZCASH_ENV=sandbox` in the meantime: buyers are sent to
> the sandbox page and simply cannot complete payment — no free orders, but no
> sales either.

If the sandbox passes, you can leave `PAYMENT_MODE=live` + `JAZZCASH_ENV=sandbox`
in place until your live credentials arrive — real buyers would be sent to the
sandbox page, so **flip `JAZZCASH_ENV=live` the moment you take a real payment.**

### Step 6 — Flip to production

```bash
npx supabase secrets set \
  JAZZCASH_MERCHANT_ID="<live merchant id>" \
  JAZZCASH_PASSWORD="<live password>" \
  JAZZCASH_INTEGRITY_SALT="<live integrity salt>" \
  JAZZCASH_ENV="live" \
  PAYMENT_MODE="live" \
  --yes
```

Final checks:

- [ ] `curl -sI https://zephra.fixarestudio.com/ | head -1` → `200`
- [ ] One real end-to-end payment with your own JazzCash wallet (small order)
- [ ] Order fulfilled; `payment_transaction_id` holds the gateway's RRN
- [ ] `.env.secrets` updated to match what is deployed
- [ ] Secrets rotated if they were ever pasted somewhere public

### Response codes

| `pp_ResponseCode` | Meaning | What Zephra does |
|---|---|---|
| `000` | Success | records the payment, calls `fulfill_order`, green banner |
| `124`, `157`, `210`, `156` | Not final yet (voucher / awaiting confirmation) | order stays `payment_processing`, amber banner — never treated as failure |
| anything else | Declined / cancelled / expired (e.g. `116`) | order `payment_failed`, red banner with the code, no leads unlocked |

The authoritative list ships in your merchant integration PDF.

**If money was taken but the order isn't fulfilled** (crash between the payment
write and `fulfill_order`): the payment fields are already recorded, so run in the
SQL editor — `select public.fulfill_order(<order_id>);` — and the leads unlock.
The function logs will show the `fulfillment failed after payment` entry.

---

## 8.5 Going live with Safepay payments (the checkout's live path)

The checkout's single payment tile routes through **Safepay** — an
SBP-licensed PSO/PSP (Y Combinator and Stripe backed) whose hosted checkout
takes Visa, Mastercard and Raast. Zephra ships the complete integration: two
Edge Functions plus the checkout hand-off. Nothing here touches card data: the
buyer pays on Safepay's own hosted page.

**Why Safepay instead of a direct JazzCash merchant account:** individuals,
sole proprietors and freelancers can be approved with just a **CNIC + a
personal bank account maintenance certificate + an FBR NTN** — no company
registration, no partnership deed, no board resolutions. The sandbox needs
**no documents at all** (Step 1A), so you can test the whole flow today.

### How a live payment flows

1. The buyer clicks pay → `create-order` stores a `pending_payment` order. The
   amount is computed server-side from `pricing_tiers` (a DB trigger recomputes
   it on every write — the client can never set a price).
2. The browser calls **`safepay-initiate`** (authenticated). The server re-reads
   the order, converts `total_price_pkr` to paisa, creates a **payment tracker**
   (`POST /order/payments/v3/`), fetches a 1-hour checkout token
   (`POST /client/passport/v1/token`), stores the tracker on the order, and
   returns the hosted-checkout URL.
3. The browser navigates to that URL — a real page navigation, so the SPA
   unloads here on purpose.
4. The buyer pays on Safepay's domain (card or Raast).
5. Safepay takes **two independent ways back**, both verified:
   - **browser return** — redirects to `safepay-return?tracker=track_…`; the
     function re-fetches the tracker from Safepay's API (authenticated with the
     secret key) and trusts only that answer: `TRACKER_ENDED` = paid. The query
     string alone proves nothing.
   - **webhook** — POSTs `payment.succeeded` / `payment.failed` with an
     `X-SFPY-SIGNATURE` header: HMAC-SHA512 (hex) over the raw body, keyed by
     the endpoint's shared secret. A forged POST cannot produce it.
6. Either leg: match the order → re-check amount + currency → write the payment
   fields → call `fulfill_order` (service-role only) → bounce the browser to
   `/vault?payment=…` where the vault shows the outcome. Every update is
   status-guarded and `fulfill_order` is idempotent, so duplicate deliveries
   never double-fulfil.

`safepay-return` is the **only** code path in live mode that may mark an order
paid — exactly what README → *Payment modes* says a real webhook must do.

### Step 1 — Get credentials

**A. Sandbox — free, self-serve, ~5 minutes, NO documents:**

1. Sign up: **https://sandbox.api.getsafepay.com/dashboard/signup**
   (fields: email, password, phone, business name, website — nothing else).
   Sandbox and live accounts are separate; the live signup is
   https://getsafepay.com/dashboard/signup.
2. **Developers → API**: copy the **Public API Key** (starts `sec_`) →
   `SAFEPAY_API_KEY`, and the **Private API Secret Key** → `SAFEPAY_SECRET_KEY`.
3. **Developers → Endpoints** → *View shared secret* → `SAFEPAY_WEBHOOK_SECRET`.

**B. Live — light onboarding for individuals:**

1. Apply at **https://getsafepay.com/dashboard/signup** and complete KYC.
   Documents for sole proprietors / freelancers (Safepay's own list):
   - **CNIC** scan, front and back
   - **Bank account maintenance certificate** (< 3 months old) — a *personal*
     account is fine
   - **FBR NTN certificate** — free and self-service at iris.fbr.gov.pk
   - (Registered businesses supply registration proof etc. on top)
2. They review your site — `zephra.fixarestudio.com` already qualifies.
3. Approved → live keys from **Developers → API** and **Developers →
   Endpoints** (each environment has its own complete key set; they never
   cross over).

**Fees** (published standard pricing — confirm on
https://safepay.com.pk/pricing before signing): no setup fee, no monthly fee ·
domestic cards **2.9% + Rs 30** per successful payment · **Raast up to 1.5%** ·
disputes Rs 3,000 · taxes extra.

### Step 2 — Register the webhook endpoint

In the **Sandbox dashboard now**, and in the **Live dashboard before go-live**
(Developers → Endpoints → **+ Add an endpoint**), enter exactly:

```
https://dgaceqexrazvnmcmazio.supabase.co/functions/v1/safepay-return
```

Select the events **`payment.succeeded`** and **`payment.failed`** (the
`2.0.0` versions) → **Subscribe**. The *View shared secret* value on that page
is your `SAFEPAY_WEBHOOK_SECRET` — sandbox and live secrets differ.

The browser return needs **no registration**: `safepay-initiate` sends
`redirect_url` / `cancel_url` with every session.

### Step 3 — Set the secrets

```bash
npx supabase secrets set \
  SAFEPAY_API_KEY="sec_......" \
  SAFEPAY_SECRET_KEY="......" \
  SAFEPAY_WEBHOOK_SECRET="......" \
  SAFEPAY_ENV="sandbox" \
  PAYMENT_MODE="live" \
  --yes
```

- `SAFEPAY_ENV` picks the hosts: `sandbox` (default) or `production`. The API
  host and the checkout host differ per environment
  (`sandbox.api.getsafepay.com` vs `getsafepay.com/embedded/`) — the code
  builds both from this one switch, so never mix credential sets across it.
- Keep `PAYMENT_MODE=test` while developing; step 5 flips it.
- Mirror the values in `.env.secrets` (gitignored). Never commit credentials.
- Agent/CI mode requires `--yes`.

### Step 4 — Deploy the two functions

```bash
npx supabase functions deploy safepay-initiate --yes
npx supabase functions deploy safepay-return --no-verify-jwt --yes
```

`--no-verify-jwt` on the return leg is deliberate: Safepay's browser redirect
and its webhook carry no `Authorization` header, so Supabase's gateway would
reject both before our code runs. Authenticity comes from the tracker re-fetch
(browser leg) and the HMAC (webhook leg) instead — both authenticate the
*payload*, not the transport.

Also **rebuild and redeploy the frontend** (§5: `npm run build` + publish
`dist/`) — the checkout tile, its copy and the vault banner changed with this
integration. An old bundle still calling `jazzcash-initiate` keeps working in
test mode, but would fail in live mode against Safepay-only credentials.

### Step 5 — Test against the sandbox

The gateway path only activates when `PAYMENT_MODE=live`, so sandbox testing
means **live mode + sandbox environment** — the combination below never touches
real money:

```bash
npx supabase secrets set PAYMENT_MODE="live" SAFEPAY_ENV="sandbox" --yes
```

Then run a real checkout:

- [ ] The browser lands on `sandbox.api.getsafepay.com/embedded/…` (an
      `api.getsafepay.com` or `getsafepay.com` host means `SAFEPAY_ENV` is
      wrong — redeploy not needed, just fix the secret)
- [ ] Pay with Safepay's test cards:
      https://safepay-docs.netlify.app/developers/safepay/test-cards
- [ ] Return lands on `/vault` with the **green** "Payment received" banner, the
      order shows fulfilled, and a CSV downloads
- [ ] A declined card → **red** banner, order `payment_failed`, no leads unlocked
- [ ] Re-opening the return URL (or pressing Back) does **not** double-fulfil —
      the update is status-guarded and `fulfill_order` is idempotent
- [ ] The webhook fired too: Sandbox dashboard → Developers → Endpoints shows
      the delivery, and the function logs show `webhook fulfilled` (or the
      browser leg's `fulfilled` entry) with no errors

> ⚠️ **Don't point real traffic at the site while `PAYMENT_MODE=test`** — every
> order would be fulfilled for free. With `PAYMENT_MODE=live` +
> `SAFEPAY_ENV=sandbox` buyers reach the sandbox page and simply cannot complete
> payment: no free orders, but no sales either.

If the sandbox passes, leave `PAYMENT_MODE=live` + `SAFEPAY_ENV=sandbox` in
place until your live account is approved — **flip `SAFEPAY_ENV=production`
the moment you take a real payment.**

### Step 6 — Flip to production

```bash
npx supabase secrets set \
  SAFEPAY_API_KEY="<live sec_ key>" \
  SAFEPAY_SECRET_KEY="<live secret key>" \
  SAFEPAY_WEBHOOK_SECRET="<live endpoint shared secret>" \
  SAFEPAY_ENV="production" \
  PAYMENT_MODE="live" \
  --yes
```

Before flipping: the **live** webhook endpoint must be registered (Step 2,
live dashboard) with the live shared secret.

Final checks:

- [ ] `curl -sI https://zephra.fixarestudio.com/ | head -1` → `200`
- [ ] One real end-to-end payment (small order, your own card)
- [ ] Order fulfilled; `payment_transaction_id` holds the tracker (`track_…`)
- [ ] `.env.secrets` updated to match what is deployed
- [ ] Secrets rotated if they were ever pasted somewhere public

### Outcome states

| Source | State / event | What Zephra does |
|---|---|---|
| tracker (browser leg) | `TRACKER_ENDED` | paid → verify amount → record → `fulfill_order` → green banner |
| tracker | `TRACKER_CANCELLED`, `TRACKER_EXPIRED` | order `payment_failed` → red banner |
| tracker | anything else (`STARTED`, `ENROLLED`, `AUTHORIZED`…) | order `payment_processing` → amber banner; the webhook finishes the job |
| webhook | `payment.succeeded` (valid HMAC, amount matches) | same as `TRACKER_ENDED` — even if the browser never came back |
| webhook | `payment.failed` | order `payment_failed` — never downgrades an already-fulfilled order |
| webhook | other events (refunds, voids, …) | acknowledged with `200`, logged, no automatic action |

**If money was taken but the order isn't fulfilled** (crash between the payment
write and `fulfill_order`): the webhook leg returns `500` for that case, so
Safepay **retries it automatically** — check the function logs first. If it
keeps failing, run in the SQL editor — `select public.fulfill_order(<order_id>);`
— and the leads unlock.

---

## 9. Shipping updates

| Change | What you run |
|---|---|
| Frontend code | `git push` → Pages rebuilds automatically (~1 min) |
| Database schema | Add the next numbered file `supabase/migrations/046_*.sql`, then `npx supabase db push --remote --yes` |
| Edge Function code | `npx supabase functions deploy <name>` |
| Secrets | `npx supabase secrets set KEY=value --yes` |

Applied migrations are tracked **by filename** — editing an already-pushed file
does nothing. Never rewrite migration history.

---

## 10. Free-tier limits — when you'll outgrow them

**Cloudflare Pages (free):** 500 builds/month, 1 concurrent build, 20-min build
timeout, 20,000 files per site, 25 MiB max file. This app ships **19 files /
2.3 MB total** (2 hashed bundles in `dist/assets/`), so file count and size are
non-issues; 500 builds/month is plenty for pushes. Static requests are unlimited.

**Supabase (free)** — the real constraint for a 211k-lead dataset:
- 500 MB database — watch `pg_database_size()` as leads grow
- 2 free projects per account
- Edge Function invocations/monthly cap — alerts + orders are low-volume, the
  ingestion batch is the thing to watch
- 5 GB egress/month

Check current numbers at supabase.com/pricing — they change more often than the
host's.

**Upgrade triggers:** DB > 400 MB → Supabase Pro ($25/mo); Pages builds exhausted
or needing Functions at scale → Workers Paid ($5/mo); if Vercel is ever required →
Pro ($20/mo).

---

## 11. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Blank white page, console: `supabaseUrl is required` | Env vars missing at build time | Add `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` in the Pages dashboard, **redeploy** (they're baked into the bundle) |
| 404 on `/explorer` after refresh | SPA rewrite not applied | Confirm `public/_redirects` made it into `dist/`; on Vercel add `vercel.json` |
| `Invalid API key` / 401 on load | Wrong anon key or URL | Re-copy from Supabase → Project Settings → API; redeploy |
| Old `LAAS` text still showing | Stale browser cache | Hard refresh; hashed assets mean this is rare |
| Alert email links to `localhost` | `APP_URL` secret not updated | `npx supabase secrets set APP_URL=https://zephra.fixarestudio.com --yes`, then redeploy `send-territory-alerts` |
| Build fails at `tsc` | Type error — build runs `tsc && vite build` | Fix locally: `npm run lint` |
| Deploy rejected / paused | Host terms (commercial use) | See §1 — use Cloudflare Pages or Netlify |
| Buyer bounces to `/vault?payment=error` instantly | `SAFEPAY_*` / `JAZZCASH_*` secret missing, or a failed tracker fetch | `npx supabase secrets list`; then the `safepay-return` / `jazzcash-return` logs — §8.5 / §8 |
| Safepay webhook returns `403 Invalid signature` | Wrong or rotated shared secret, or sandbox secret used against live (or vice versa) | `SAFEPAY_WEBHOOK_SECRET` must be the *View shared secret* value from the **same** environment's Endpoints page — §8.5 step 2 |
| Safepay webhook returns `500 Webhook secret not configured` | `SAFEPAY_WEBHOOK_SECRET` never set | Set it (§8.5 step 3) — the function refuses to acknowledge events it cannot authenticate |
| Gateway says "Invalid transaction" / hash error on submit | Signed with sandbox salt against live endpoint (or vice versa) | `JAZZCASH_ENV` must match the credential set — see §8 step 6 |
| Order stuck in `payment_processing` | Pending state, or a crash after payment | Check `safepay-return` (or `jazzcash-return`) logs; Safepay webhooks retry automatically on failure — if money was taken, `select public.fulfill_order(<id>);` in the SQL editor |
| Buyers receive leads without paying | Site published while `PAYMENT_MODE=test` | Set `PAYMENT_MODE=live` (§8.5 step 6) — test mode fulfils every order locally |

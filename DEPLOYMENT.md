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

**Sandbox first.** Register at the Sandbox Developer Portal (`sandbox.jazzcash.com.pk`).
You get three separate values — they are *not* interchangeable:

| Secret | What it is |
|---|---|
| `JAZZCASH_MERCHANT_ID` | e.g. `MC12345` |
| `JAZZCASH_PASSWORD` | the integration password, **not** your portal login |
| `JAZZCASH_INTEGRITY_SALT` | the HMAC key that signs and verifies every message |

**Production** requires a merchant contract with JazzCash; the production portal
issues a *separate* set of the same three values. Sandbox credentials never work
against `payments.jazzcash.com.pk` and vice versa.

### Step 2 — Register the Return URL

In the merchant portal, add exactly:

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

- `JAZZCASH_ENV` picks the endpoint: `sandbox` (default) or `live`.
  `JAZZCASH_ENDPOINT` overrides it outright if your integration PDF disagrees with
  the built-in URLs.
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

- [ ] The browser lands on `sandbox.jazzcash.com.pk` (if you see
      `payments.jazzcash.com.pk`, `JAZZCASH_ENV` is wrong — flip back immediately)
- [ ] Pay with the test wallet/card numbers listed in your Sandbox Developer Portal
- [ ] Return lands on `/vault` with the **green** "Payment received" banner, the
      order shows fulfilled, and a CSV downloads
- [ ] A declined payment → **red** banner with the JazzCash code, order
      `payment_failed`, no leads unlocked
- [ ] Re-opening the return URL (or pressing Back) does **not** double-fulfil —
      the update is guarded by status, so it is idempotent
- [ ] No errors in the function logs (Supabase dashboard → Edge Functions →
      `jazzcash-return`)

> **The checkout offers JazzCash only** — the Test and Card buttons were removed
> before launch, so a buyer can never select an unimplemented method. The same
> JazzCash button drives both modes: `PAYMENT_MODE=test` fulfils the order locally
> without a charge (the dev flow), `PAYMENT_MODE=live` redirects to the gateway.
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
| Buyer bounces to `/vault?payment=error` instantly | `JAZZCASH_*` secret missing, or hash mismatch | `npx supabase secrets list`; a mismatch usually means a wrong Integrity Salt or a stray `pp_` field — see §8 |
| Gateway says "Invalid transaction" / hash error on submit | Signed with sandbox salt against live endpoint (or vice versa) | `JAZZCASH_ENV` must match the credential set — see §8 step 6 |
| Order stuck in `payment_processing` | Pending response code, or a crash after payment | Check `jazzcash-return` logs; if money was taken, `select public.fulfill_order(<id>);` in the SQL editor |
| Buyers receive leads without paying | Site published while `PAYMENT_MODE=test` | Set `PAYMENT_MODE=live` (§8 step 6) — test mode fulfils every order locally |

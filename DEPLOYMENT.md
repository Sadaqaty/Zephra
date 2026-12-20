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

## 8. Shipping updates

| Change | What you run |
|---|---|
| Frontend code | `git push` → Pages rebuilds automatically (~1 min) |
| Database schema | Add the next numbered file `supabase/migrations/046_*.sql`, then `npx supabase db push --remote --yes` |
| Edge Function code | `npx supabase functions deploy <name>` |
| Secrets | `npx supabase secrets set KEY=value --yes` |

Applied migrations are tracked **by filename** — editing an already-pushed file
does nothing. Never rewrite migration history.

---

## 9. Free-tier limits — when you'll outgrow them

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

## 10. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Blank white page, console: `supabaseUrl is required` | Env vars missing at build time | Add `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` in the Pages dashboard, **redeploy** (they're baked into the bundle) |
| 404 on `/explorer` after refresh | SPA rewrite not applied | Confirm `public/_redirects` made it into `dist/`; on Vercel add `vercel.json` |
| `Invalid API key` / 401 on load | Wrong anon key or URL | Re-copy from Supabase → Project Settings → API; redeploy |
| Old `LAAS` text still showing | Stale browser cache | Hard refresh; hashed assets mean this is rare |
| Alert email links to `localhost` | `APP_URL` secret not updated | `npx supabase secrets set APP_URL=https://zephra.fixarestudio.com --yes`, then redeploy `send-territory-alerts` |
| Build fails at `tsc` | Type error — build runs `tsc && vite build` | Fix locally: `npm run lint` |
| Deploy rejected / paused | Host terms (commercial use) | See §1 — use Cloudflare Pages or Netlify |

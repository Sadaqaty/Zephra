# Archived (do not deploy)

Everything in this folder is from the **original, pre-rewrite LAAS** — the version that
ran on two Supabase projects with RLS disabled. It is kept for reference only.

**Nothing in `legacy/` is part of the current system. It is deliberately kept outside
`supabase/` so that `supabase db push` and `supabase functions deploy` can never pick
it up.**

## Why the migrations were removed from `supabase/migrations/`

`01_platform_schema.sql` and `02_leads_schema.sql` sort **after** `005_…`, so applying
migrations in filename order would run them *last*, on top of the hardened schema:

| File | What it would have undone |
|---|---|
| `01_platform_schema.sql` | `CREATE OR REPLACE public.handle_new_user()` — replaces the current profile trigger with the old one. Also adds a client-side `UPDATE` policy on `orders`. |
| `02_leads_schema.sql` | `CREATE POLICY "Public anon leads overview read" ON public.leads FOR SELECT TO anon, authenticated USING (true)` — re-grants anon read access to the lead table, which is exactly the leak migration 001 closes. It also adds a second, unmasked-shaped `get_leads_in_bounds` overload. |

## Why the functions were removed from `supabase/functions/`

| Function | Problem |
|---|---|
| `copy-leads-to-order` | **No authentication.** It read `orderId` from the body, pulled unmasked leads (`select('*, contacts(*)')`) with the service-role key, inserted them into `order_leads`, and marked the order `delivered` — with **no ownership check and no payment check**. Anyone holding the public anon key could fulfil any order for free. Superseded by `fulfill_order()`. |
| `stripe-webhook` | When `STRIPE_WEBHOOK_SECRET` was unset it fell back to `JSON.parse(body)` with no signature verification, then marked orders fulfilled and called the function above. |
| `jazzcash-init` / `jazzcash-webhook` | Same era, same dual-project env vars (`VITE_SUPABASE_PLATFORM_URL`, `SUPABASE_LEADS_SERVICE_ROLE_KEY`) that no longer exist. |
| `generate-csv` | Redundant — CSV export now happens client-side from `order_leads`, which RLS already restricts to the owner of a **fulfilled** order. |
| `send-whatsapp` | Unused by the current app. |

## Re-introducing a payment gateway

Do **not** resurrect these files. The current contract is:

1. Client calls `create-order` → order created as `pending_payment`, price computed
   server-side by the `enforce_order_pricing` trigger.
2. Client calls `confirm-payment` → verifies the order, marks it
   `payment_processing` + `payment_verified_at`, then calls `fulfill_order()`.
3. `PAYMENT_MODE=live` makes `confirm-payment` **refuse**, so a real gateway must take
   over step 2. The gateway's webhook should, after verifying its own signature, perform
   the same two updates with the service-role key and then call `fulfill_order(order_id)`.

The webhook must verify its signature on **every** request and must never fall back to
trusting the raw body.

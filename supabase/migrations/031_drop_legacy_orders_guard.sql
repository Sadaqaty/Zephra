-- LAAS 031 — DROP THE LEGACY orders_guard TRIGGER THAT UNDOES EVERY PAYMENT
--
-- Root cause of "Payment accepted but fulfillment failed":
--
--   trg_orders_guard BEFORE INSERT OR UPDATE ON public.orders
--     -> orders_guard()
--
-- This function exists in NO migration in this repo. It is a leftover from
-- the original (buggy) build; see legacy/README.md for why old schema lives
-- outside supabase/. Its body:
--
--   v_role := COALESCE(current_setting('request.jwt.claim.role', true), '');
--   ...
--   IF v_role <> 'service_role' THEN
--     NEW.status              := OLD.status;
--     NEW.payment_verified_at := OLD.payment_verified_at;   -- silently reverted
--     NEW.delivered_at        := OLD.delivered_at;
--     NEW.total_leads         := OLD.total_leads;
--   END IF;
--
-- `request.jwt.claim.role` is the per-claim setting older PostgREST exposed.
-- Current PostgREST (Supabase runs v12+) publishes the whole token as
-- request.jwt.claims instead, so current_setting(...) returns NULL and v_role
-- becomes ''. The guard therefore concludes "not service_role" for EVERY
-- caller -- including the service role the Edge Functions use -- and rewinds
-- status/payment/delivery to their previous values.
--
-- Measured in 028/029: UPDATE ... SET payment_verified_at = now() reported
-- ROW_COUNT = 1 and raised nothing, yet the row read back as
-- "pending_payment @ NULL". confirm-payment then called fulfill_order, which
-- found payment_verified_at IS NULL and raised
-- "Order 1 has no verified payment" -> generic 500.
--
-- WHY DROPPING IT IS SAFE — every protection it claimed is already provided
-- by mechanisms that are actually working:
--
--   * price tampering  -> trg_enforce_order_pricing recomputes
--                          total_price_pkr / total_price_usd / total_leads on
--                          EVERY insert and update, server-side (002 §6).
--   * client marks own order paid on INSERT -> enforce_order_pricing forces
--                          status back to 'pending_payment' unless the caller
--                          is already in a pre-payment state (002 §6).
--   * client rewrites an order at all -> public.orders has ONLY insert and
--                          select policies (order_insert_own /
--                          order_select_own / orders_insert_own /
--                          orders_select_own). With RLS enabled and no UPDATE
--                          policy, an authenticated UPDATE matches zero rows,
--                          so the client cannot reach the code path the guard
--                          was protecting. anon is REVOKE'd entirely (002).
--
-- So the guard was redundant for security and fatal for fulfilment: it
-- protected a door that RLS had already bricked, while blocking the one
-- door the server itself needed to walk through.
--
-- Also drops the three diagnostic functions added in 027-030 now that the
-- fault is identified; they were deliberately narrow and should not linger
-- on a production database.
-- ------------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_orders_guard ON public.orders;
DROP FUNCTION IF EXISTS public.orders_guard();

DROP FUNCTION IF EXISTS public.laas_fulfill_diag(bigint);
DROP FUNCTION IF EXISTS public.laas_diag_dump(text);

NOTIFY pgrst, 'reload schema';

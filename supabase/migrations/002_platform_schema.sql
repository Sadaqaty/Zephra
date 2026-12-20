-- ==============================================================================
-- LAAS 002 — PLATFORM SCHEMA (profiles, orders, order_leads, pricing)
-- Run AFTER 001_lockdown_sensitive_tables.sql
--
-- SECURITY MODEL
--   * Clients never set price or status. A trigger recomputes the price on every
--     write, and only the service_role (Edge Functions) can mark an order paid.
--   * order_leads is INSERT-only by service_role: it is the only place unmasked
--     contact data ever lives, and it is readable solely by the order's owner.
--   * profiles rows are created automatically by the auth trigger.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. PROFILES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id           uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email        text NOT NULL,
  full_name    text,
  company_name text,
  phone        text,
  role         text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'agent')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 2. PRICING TIERS (server-side source of truth for cost)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pricing_tiers (
  id          serial PRIMARY KEY,
  min_leads   integer NOT NULL CHECK (min_leads > 0),
  max_leads   integer CHECK (max_leads IS NULL OR max_leads >= min_leads),
  price_pkr   numeric(12,2) NOT NULL CHECK (price_pkr >= 0),
  label       text NOT NULL,
  active      boolean NOT NULL DEFAULT true
);

TRUNCATE public.pricing_tiers RESTART IDENTITY;

INSERT INTO public.pricing_tiers (min_leads, max_leads, price_pkr, label) VALUES
  (1,    499,   5.00, 'Standard'),
  (500,  4999,  4.00, 'Growth'),
  (5000, NULL,  3.00, 'Enterprise');

-- ------------------------------------------------------------------------------
-- 3. ORDERS
--    total_price_pkr / total_price_usd are WRITE-ONLY for clients: the trigger
--    below overwrites them with the server-computed value on every insert/update.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id                      bigserial PRIMARY KEY,
  user_id                 uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_type              text NOT NULL DEFAULT 'instant'
                                CHECK (order_type IN ('instant', 'on_demand')),
  status                  text NOT NULL DEFAULT 'pending_payment'
                                CHECK (status IN (
                                  'pending_payment','payment_processing','payment_failed',
                                  'fulfillment_pending','fulfilled','delivered','cancelled'
                                )),
  polygon_geojson         jsonb,
  filters_applied         jsonb NOT NULL DEFAULT '{}'::jsonb,
  requested_leads         integer NOT NULL DEFAULT 0 CHECK (requested_leads >= 0),
  total_leads             integer NOT NULL DEFAULT 0 CHECK (total_leads >= 0),
  total_price_pkr         numeric(12,2) NOT NULL DEFAULT 0,
  total_price_usd         numeric(12,2) NOT NULL DEFAULT 0,
  payment_method          text CHECK (payment_method IN ('jazzcash','easypaisa','stripe','test')),
  payment_transaction_id  text,
  payment_verified_at     timestamptz,
  fulfillment_deadline    timestamptz,
  delivered_at            timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 4. ORDER_LEADS — the paid vault. Unmasked contact data lives ONLY here.
--    No client INSERT/UPDATE/DELETE policy is ever created for this table.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_leads (
  id             bigserial PRIMARY KEY,
  order_id       bigint NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  lead_id        bigint REFERENCES public.leads(id) ON DELETE SET NULL,
  lead_snapshot  jsonb NOT NULL,
  downloaded_at  timestamptz,
  download_count integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, lead_id)
);

-- ------------------------------------------------------------------------------
-- 5. SERVER-SIDE PRICING FUNCTION
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calculate_order_price(p_lead_count integer)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT t.price_pkr * LEAST(GREATEST(p_lead_count, 0), 1000000)
      FROM public.pricing_tiers t
      WHERE t.active
        AND p_lead_count >= t.min_leads
        AND (t.max_leads IS NULL OR p_lead_count <= t.max_leads)
      ORDER BY t.min_leads DESC
      LIMIT 1
    ),
    0
  );
$$;

-- ------------------------------------------------------------------------------
-- 6. TRIGGER: force server-computed pricing on every write
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_order_pricing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unit numeric(12,2);
BEGIN
  NEW.total_leads := LEAST(GREATEST(COALESCE(NEW.requested_leads, NEW.total_leads, 0), 0), 1000000);

  SELECT t.price_pkr INTO v_unit
  FROM public.pricing_tiers t
  WHERE t.active
    AND NEW.total_leads >= t.min_leads
    AND (t.max_leads IS NULL OR NEW.total_leads <= t.max_leads)
  ORDER BY t.min_leads DESC
  LIMIT 1;

  NEW.total_price_pkr := COALESCE(NEW.total_leads * COALESCE(v_unit, 0), 0);
  NEW.total_price_usd := ROUND((NEW.total_price_pkr / 280.0)::numeric, 2);

  -- A client may never create a "paid" order by itself.
  IF TG_OP = 'INSERT' AND NEW.status NOT IN ('pending_payment', 'payment_failed', 'cancelled') THEN
    NEW.status := 'pending_payment';
  END IF;

  IF NEW.payment_verified_at IS NOT NULL AND NEW.delivered_at IS NULL THEN
    NEW.fulfillment_deadline := COALESCE(NEW.fulfillment_deadline, now() + interval '15 minutes');
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_order_pricing ON public.orders;
CREATE TRIGGER trg_enforce_order_pricing
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_order_pricing();

-- ------------------------------------------------------------------------------
-- 7. TRIGGER: auto-create a profile when a user signs up
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'full_name', '')), '')
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Backfill profiles for any account created before this migration.
INSERT INTO public.profiles (id, email, full_name)
SELECT u.id,
       u.email,
       NULLIF(btrim(COALESCE(u.raw_user_meta_data->>'full_name', '')), '')
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 8. INDEXES
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_orders_user_id     ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status      ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at  ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_leads_order  ON public.order_leads(order_id);

-- ------------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_leads   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricing_tiers ENABLE ROW LEVEL SECURITY;

-- Profiles -------------------------------------------------------------------
DROP POLICY IF EXISTS "profile_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profile_update_own" ON public.profiles;
DROP POLICY IF EXISTS "profile_insert_own" ON public.profiles;

CREATE POLICY "profile_select_own" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());

CREATE POLICY "profile_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Column-level privileges stop clients from rewriting `id`, `email` or `role`.
-- (A policy subquery on the same table would cause infinite recursion, so the
--  guard lives in the GRANT instead.)
REVOKE ALL ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, company_name, phone, updated_at) ON public.profiles TO authenticated;

-- NOTE: no INSERT policy — profiles are created only by the auth trigger.
-- NOTE: no DELETE policy — accounts are never self-deleted from the client.

-- Orders ---------------------------------------------------------------------
DROP POLICY IF EXISTS "order_select_own" ON public.orders;
DROP POLICY IF EXISTS "order_insert_own" ON public.orders;

CREATE POLICY "order_select_own" ON public.orders
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "order_insert_own" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status IN ('pending_payment', 'payment_failed')
  );

-- NOTE: deliberately NO UPDATE and NO DELETE policy for clients.
-- Status transitions happen only via the service_role in Edge Functions.

-- Order leads ----------------------------------------------------------------
DROP POLICY IF EXISTS "order_leads_select_own" ON public.order_leads;

CREATE POLICY "order_leads_select_own" ON public.order_leads
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_leads.order_id
        AND o.user_id = auth.uid()
        AND o.status IN ('fulfilled', 'delivered')
    )
  );

-- NOTE: no INSERT/UPDATE/DELETE policies — service_role only.

-- Pricing tiers (read-only for the UI to quote prices) -----------------------
DROP POLICY IF EXISTS "pricing_select_active" ON public.pricing_tiers;

CREATE POLICY "pricing_select_active" ON public.pricing_tiers
  FOR SELECT TO authenticated USING (active = true);

REVOKE ALL ON public.orders      FROM anon;
REVOKE ALL ON public.order_leads FROM anon;
REVOKE ALL ON public.profiles    FROM anon;

GRANT SELECT ON public.pricing_tiers TO authenticated;

NOTIFY pgrst, 'reload schema';

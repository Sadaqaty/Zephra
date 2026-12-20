-- LAAS 006 — RECONCILE PRE-EXISTING PRODUCTION SHAPES
--
-- Diagnostic findings from the live project (dgaceqexrazvnmcmazio):
--   * public.lead_alerts pre-existed with id bigint (ours would be uuid) and is
--     missing the `attempts` column that send-territory-alerts reads/writes.
--     Its UNIQUE (territory_id, lead_id) index is present, so ON CONFLICT works.
--   * public.profiles carries two LEGACY policies that query profiles from
--     within a profiles policy → SQLSTATE 42P17 "infinite recursion", which
--     breaks every profile read. They are dropped below; our non-recursive
--     policy_select_own / profile_update_own stay.
--   * No legacy rows to preserve (lead_alerts=0, territories=0, orders=0,
--     profiles=1 backfilled by 002) and no pre-existing trigger on leads.
--   * Legacy helper functions (get_category_stats, get_category_locations,
--     get_standard_category_stats, merge_categories) are intentionally kept —
--     the enrichment pipeline may call them.
-- ------------------------------------------------------------------------------

-- 1. The retry counter the alert deliverer depends on.
ALTER TABLE public.lead_alerts
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;

-- 2. Normalise the status CHECK so every state the pipeline writes is legal.
--    Only constraints that mention `status` are touched.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'public.lead_alerts'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.lead_alerts DROP CONSTRAINT %I', c.conname);
  END LOOP;

  ALTER TABLE public.lead_alerts
    ADD CONSTRAINT lead_alerts_status_check
    CHECK (status IN ('pending','sending','sent','failed','skipped'));
END $$;

-- 3. Remove the legacy self-referential policies that cause infinite recursion.
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;

-- 4. Belt and braces: guarantee exactly our two non-recursive profile policies.
DROP POLICY IF EXISTS "profile_select_own" ON public.profiles;
CREATE POLICY "profile_select_own" ON public.profiles
  FOR SELECT TO authenticated USING (id = auth.uid());

DROP POLICY IF EXISTS "profile_update_own" ON public.profiles;
CREATE POLICY "profile_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Profiles are created only by the auth trigger — no INSERT/DELETE policy.
REVOKE ALL ON public.profiles FROM anon;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, company_name, phone, updated_at) ON public.profiles TO authenticated;

NOTIFY pgrst, 'reload schema';

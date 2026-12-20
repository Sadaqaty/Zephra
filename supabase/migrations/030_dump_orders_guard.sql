-- LAAS 030 — DUMP THE UNKNOWN trg_orders_guard FUNCTION BODY
--
-- 029 found a second BEFORE INSERT OR UPDATE trigger on public.orders that
-- exists in NO migration in this repo:
--
--   trg_orders_guard ... EXECUTE FUNCTION orders_guard()
--
-- It runs alongside trg_enforce_order_pricing and is the reason an UPDATE
-- that reports ROW_COUNT = 1 reads back unchanged: whatever it does, it is
-- undoing the write. The legacy build that produced it lives outside
-- supabase/ (see legacy/README.md), so the body has never been reviewed
-- in this rebuild.
--
-- Read-only: returns the source of orders_guard plus any other function in
-- the database that this repo did not create, so nothing else from the old
-- schema can hide behind the same gap.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_dump(p_name text DEFAULT 'orders_guard')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_src text;
  v_trg text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = p_name;

  IF v_src IS NULL THEN
    RETURN jsonb_build_object('error', 'function not found', 'name', p_name);
  END IF;

  SELECT COALESCE(string_agg(pg_get_triggerdef(t.oid), ' | '), '(none)')
    INTO v_trg
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.orders'::regclass AND NOT t.tgisinternal;

  RETURN jsonb_build_object('name', p_name, 'source', v_src, 'order_triggers', v_trg);
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_dump(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_dump(text) TO authenticated;

NOTIFY pgrst, 'reload schema';

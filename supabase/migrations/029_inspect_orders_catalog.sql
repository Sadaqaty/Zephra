-- LAAS 029 — THE UPDATE REPORTS 1 ROW BUT THE VALUE READS BACK UNCHANGED
--
-- 028 proved the UPDATE matched a row (update_rows = 1) and raised no
-- exception, yet to_jsonb() immediately afterwards still showed
-- status = pending_payment and payment_verified_at = NULL. That is only
-- possible if the write was undone or never actually stored, so stop
-- guessing and read the catalog:
--
--   * is payment_verified_at a GENERATED column? (auth.users.confirmed_at
--     was, and writing it there failed with 428C9 -- but that errors rather
--     than silently ignoring, so probably not);
--   * does it have a DEFAULT expression that could be reapplied;
--   * which triggers actually fire on orders, with timing and function body;
--   * is FORCE ROW LEVEL SECURITY on (owner would then be subject to RLS);
--   * and the raw value straight from the heap, plus the value after an
--     explicit COMMIT-visible re-read.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_fulfill_diag(p_order_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner    uuid;
  v_rows     integer := 0;
  v_gen      text;
  v_default  text;
  v_triggers text;
  v_force    boolean := false;
  v_immediate text;
  v_after    text;
  v_err      text;
BEGIN
  SELECT user_id INTO v_owner FROM public.orders WHERE id = p_order_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('error', 'Order not found');
  END IF;
  IF v_owner IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('error', 'Not your order');
  END IF;

  -- generated column? attgenerated: '' = no, 's' = stored, 'v' = virtual
  SELECT CASE a.attgenerated WHEN '' THEN NULL WHEN 's' THEN 'STORED' ELSE 'VIRTUAL' END,
         pg_get_expr(d.adbin, d.adrelid)
    INTO v_gen, v_default
    FROM pg_attribute a
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE a.attrelid = 'public.orders'::regclass
     AND a.attname = 'payment_verified_at';

  SELECT COALESCE(string_agg(
           tgname || ' [' || CASE WHEN tgisinternal THEN 'internal' ELSE 'user' END ||
           '] ' || pg_get_triggerdef(t.oid), ' | '), '(none)')
    INTO v_triggers
    FROM pg_trigger t
   WHERE t.tgrelid = 'public.orders'::regclass AND NOT t.tgisinternal;

  SELECT c.relforcerowsecurity INTO v_force
    FROM pg_class c WHERE c.oid = 'public.orders'::regclass;

  BEGIN
    UPDATE public.orders
       SET status              = 'payment_processing',
           payment_verified_at = now()
     WHERE id = p_order_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    v_err := SQLSTATE || ' ' || SQLERRM;
  END;

  -- Read back inside the same function (same transaction, same snapshot rules
  -- for a plain SELECT: should see our own write).
  SELECT status || ' @ ' || COALESCE(payment_verified_at::text, 'NULL')
    INTO v_immediate
    FROM public.orders WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'update_rows',  v_rows,
    'err',          v_err,
    'generated',    v_gen,
    'default_expr', v_default,
    'force_rls',    v_force,
    'triggers',     v_triggers,
    'readback',     v_immediate
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_fulfill_diag(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_fulfill_diag(bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';

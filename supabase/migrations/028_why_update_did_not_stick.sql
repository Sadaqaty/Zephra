-- LAAS 028 — WHY DID THE DIAGNOSTIC'S OWN UPDATE NOT STICK?
--
-- 027's UPDATE ... payment_verified_at = now() was supposed to move the order
-- into payment_processing before calling fulfill_order, but the very next
-- read still showed pending_payment / NULL, and fulfill_order then raised
-- "Order 1 has no verified payment". Either the UPDATE matched 0 rows or
-- something is rewriting it.
--
-- This returns the facts instead of guessing: ROW_COUNT of the UPDATE, the
-- row both before and after, whether RLS is even enabled on orders, and
-- whether a policy would filter the write. Read-only apart from the same
-- UPDATE 027 performs.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_fulfill_diag(p_order_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner   uuid;
  v_before  jsonb;
  v_after   jsonb;
  v_rows    integer := 0;
  v_rls     boolean := false;
  v_policies text;
  v_err     text;
  v_state   text;
BEGIN
  SELECT user_id INTO v_owner FROM public.orders WHERE id = p_order_id;
  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('error', 'Order not found', 'state', 'P0002');
  END IF;
  IF v_owner IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('error', 'Not your order', 'state', '42501');
  END IF;

  SELECT to_jsonb(o) INTO v_before FROM public.orders o WHERE id = p_order_id;

  SELECT c.relrowsecurity INTO v_rls
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'orders';

  SELECT COALESCE(string_agg(policyname || ':' || cmd, ', '), '(none)')
    INTO v_policies
    FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders';

  BEGIN
    UPDATE public.orders
       SET status                 = 'payment_processing',
           payment_verified_at    = now(),
           payment_method         = 'test',
           payment_transaction_id = COALESCE(payment_transaction_id, 'TEST_' || p_order_id)
     WHERE id = p_order_id
       AND status IN ('pending_payment', 'payment_processing', 'payment_failed');
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    -- SQLSTATE is a built-in variable inside an exception handler;
    -- RETURNED_SQLSTATE is only valid in GET STACKED DIAGNOSTICS.
    v_state := SQLSTATE;
    v_err := SQLERRM;
  END;

  SELECT to_jsonb(o) INTO v_after FROM public.orders o WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'update_rows',  v_rows,
    'err',          v_err,
    'state',        v_state,
    'rls_enabled',  v_rls,
    'policies',     v_policies,
    'before',       v_before,
    'after',        v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_fulfill_diag(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_fulfill_diag(bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';

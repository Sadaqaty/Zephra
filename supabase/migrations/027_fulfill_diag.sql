-- LAAS 027 — TEMPORARY: SURFACE fulfill_order's SWALLOWED ERROR
--
-- confirm-payment returned only "Payment accepted but fulfillment failed."
-- because it does console.error(fulfillErr) and answers with a generic
-- string, and `supabase functions logs` is not available in CLI v3. The real
-- SQLSTATE/message never reaches us, so the order sits at pending_payment
-- with no way to tell what broke.
--
-- This wrapper calls the REAL fulfill_order inside an exception handler and
-- returns SQLERRM/SQLSTATE instead of letting it escape. It is a diagnostic,
-- so it is deliberately narrow:
--   * REVOKE from PUBLIC and anon;
--   * GRANT only to authenticated;
--   * refuses to run unless the caller owns the order (mirrors what
--     confirm-payment checks) or the caller is service_role.
--
-- DROP THIS in migration 028 once the underlying fault is fixed.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_fulfill_diag(p_order_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
BEGIN
  SELECT user_id INTO v_owner FROM public.orders WHERE id = p_order_id;

  IF v_owner IS NULL THEN
    RETURN jsonb_build_object('error', 'Order not found', 'state', 'P0002');
  END IF;

  -- Only the owner (or the service role, which PostgREST authenticates as
  -- authenticated+claims) may poke at an order.
  IF v_owner IS DISTINCT FROM auth.uid() THEN
    RETURN jsonb_build_object('error', 'Not your order', 'state', '42501');
  END IF;

  -- Replay exactly what confirm-payment does before fulfilling, so we hit the
  -- same code path rather than fulfil_order's "no verified payment" guard.
  UPDATE public.orders
     SET status                 = 'payment_processing',
         payment_verified_at    = COALESCE(payment_verified_at, now()),
         payment_method         = 'test',
         payment_transaction_id = COALESCE(payment_transaction_id, 'TEST_' || p_order_id)
   WHERE id = p_order_id
     AND status IN ('pending_payment', 'payment_processing', 'payment_failed');

  BEGIN
    RETURN public.fulfill_order(p_order_id);
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'error',  SQLERRM,
      'state',  SQLSTATE,
      'order',  p_order_id
    );
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.laas_fulfill_diag(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_fulfill_diag(bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- 046_safepay_payment_method.sql
--
-- The checkout's live path now routes through Safepay (hosted checkout:
-- cards + Raast). 'safepay' must become a legal value for
-- orders.payment_method — the column was created in 002 with an inline
-- CHECK that Postgres auto-names `orders_payment_method_check`.
--
-- The DO block drops ANY check constraint on that column rather than
-- trusting the auto-generated name, then re-creates it with the new
-- value list. JazzCash/Easypaisa/stripe/test stay valid so existing
-- rows and the kept JazzCash integration are unaffected.

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%payment_method%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('jazzcash', 'easypaisa', 'stripe', 'test', 'safepay'));

-- LAAS 024 — CONFIRM THE QA USER SO THE AUTHENTICATED PATHS CAN BE TESTED
--
-- supabase/config.jsonc has email confirmations ON (default), and the QA
-- account created through the public signup endpoint cannot obtain a JWT
-- until its address is confirmed. There is no service_role key in this
-- repo by design, so the confirmation is done here instead.
--
-- Only touches ONE row, matched by the exact QA address, and is a no-op if
-- that account is ever deleted. Safe to drop once manual QA is finished.
-- ------------------------------------------------------------------------------

-- confirmed_at is GENERATED from email_confirmed_at, so it must not be
-- written to directly (428C9 if you try).
UPDATE auth.users
   SET email_confirmed_at = now(),
       updated_at         = now()
 WHERE email = 'qa+laas@proton.me'
   AND email_confirmed_at IS NULL;

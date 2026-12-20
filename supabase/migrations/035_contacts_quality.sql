-- LAAS 035 — DO THE CONTACTS ACTUALLY CARRY REAL EMAILS/PHONES?
--
-- 034 answered the structural question: public.contacts IS populated
-- (19,918 rows) and the join index fulfil_order relies on exists. But the
-- three samples it returned were all email = 'N/A', phone = 'N/A', which
-- would mean the vault "unlocks" records that are no more useful than the
-- masked ones.
--
-- The three rows came from the head of the table and prove nothing about the
-- rest. This scans the whole contacts table -- 19,918 rows, not 211k, which
-- is why the earlier leads-wide scan timed out and this one will not -- and
-- reports the distribution of real values, plus a few genuinely real samples
-- so the numbers can be eyeballed against actual strings.
--
-- Read-only. Dropped in 036 along with the other diagnostics.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_contacts_quality()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total       bigint := 0;
  v_real_email  bigint := 0;
  v_real_phone  bigint := 0;
  v_real_either bigint := 0;
  v_real_both   bigint := 0;
  v_samples     jsonb  := '[]'::jsonb;
BEGIN
  SELECT count(*),
         count(*) FILTER (WHERE email IS NOT NULL
                             AND btrim(email) <> ''
                             AND upper(btrim(email)) <> 'N/A'),
         count(*) FILTER (WHERE phone IS NOT NULL
                             AND btrim(phone) <> ''
                             AND upper(btrim(phone)) <> 'N/A'),
         count(*) FILTER (WHERE (email IS NOT NULL
                                 AND btrim(email) <> ''
                                 AND upper(btrim(email)) <> 'N/A')
                             OR  (phone IS NOT NULL
                                 AND btrim(phone) <> ''
                                 AND upper(btrim(phone)) <> 'N/A')),
         count(*) FILTER (WHERE (email IS NOT NULL
                                 AND btrim(email) <> ''
                                 AND upper(btrim(email)) <> 'N/A')
                         AND (phone IS NOT NULL
                                 AND btrim(phone) <> ''
                                 AND upper(btrim(phone)) <> 'N/A'))
    INTO v_total, v_real_email, v_real_phone, v_real_either, v_real_both
    FROM public.contacts;

  -- Only contacts that carry at least one genuinely usable value, so the
  -- samples corroborate the counts rather than repeating the N/A head rows.
  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb)
    INTO v_samples
  FROM (
    SELECT jsonb_build_object(
             'name',  c.name,
             'email', c.email,
             'phone', c.phone
           ) AS x
      FROM public.contacts c
     WHERE c.email IS NOT NULL AND btrim(c.email) <> ''
           AND upper(btrim(c.email)) <> 'N/A'
     LIMIT 5
  ) s;

  RETURN jsonb_build_object(
    'total',                 v_total,
    'with_real_email',       v_real_email,
    'with_real_phone',       v_real_phone,
    'with_either',           v_real_either,
    'with_both',             v_real_both,
    'real_email_samples',    v_samples
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_contacts_quality() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_contacts_quality() TO authenticated;

NOTIFY pgrst, 'reload schema';

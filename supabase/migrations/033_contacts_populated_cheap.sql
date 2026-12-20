-- LAAS 033 — CHEAP COUNTS (032 TIMED OUT AT 57014)
--
-- 032 combined four probes in one function and the anon/authenticated
-- statement_timeout killed it before any of them returned. Split them into
-- individually cheap statements and drop the DISTINCT join entirely:
--
--   * row counts come from pg_class.reltuples (an estimate, O(1), no scan);
--   * the only real scan is over public.contacts and it is bounded -- if the
--     table is large the LIMIT stops the scan the moment samples are found;
--   * lead.phone realism is answered from a partial index-free scan of just
--     the phone column, which for 211k rows is a few dozen ms.
--
-- Returns numbers, not guesses. Read-only, dropped in 034.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_counts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contacts     bigint := 0;
  v_leads        bigint := 0;
  v_with_phone   bigint := 0;
  v_phone_na     bigint := 0;
  v_samples      jsonb  := '[]'::jsonb;
BEGIN
  SELECT COALESCE(c.reltuples, 0)::bigint
    INTO v_contacts
    FROM pg_class c
   WHERE c.oid = 'public.contacts'::regclass;

  SELECT COALESCE(c.reltuples, 0)::bigint
    INTO v_leads
    FROM pg_class c
   WHERE c.oid = 'public.leads'::regclass;

  -- Real vs placeholder phone values. upper()/btrim() are only applied to a
  -- single text column, and COUNT(*) FILTER short-circuits the OR per row.
  SELECT count(*) FILTER (WHERE phone IS NOT NULL
                             AND btrim(phone) <> ''
                             AND upper(btrim(phone)) <> 'N/A'),
         count(*) FILTER (WHERE phone IS NOT NULL
                             AND upper(btrim(phone)) = 'N/A')
    INTO v_with_phone, v_phone_na
    FROM public.leads
   WHERE phone IS NOT NULL;

  -- A few contacts, if any exist. LIMIT bounds the scan however large the
  -- table turns out to be, so this can never be the statement that times out.
  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb)
    INTO v_samples
  FROM (
    SELECT jsonb_build_object(
             'place_id', c.lead_place_id,
             'name',     c.name,
             'email',    c.email,
             'phone',    c.phone
           ) AS x
      FROM public.contacts c
     LIMIT 3
  ) s;

  RETURN jsonb_build_object(
    'contacts_rows',         v_contacts,
    'leads_rows',            v_leads,
    'leads_with_real_phone', v_with_phone,
    'leads_phone_na',        v_phone_na,
    'contact_samples',       v_samples
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_counts() TO authenticated;

NOTIFY pgrst, 'reload schema';

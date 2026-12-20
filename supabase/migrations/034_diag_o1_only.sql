-- LAAS 034 — O(1) ONLY (033 STILL TIMED OUT)
--
-- 033 replaced the failing DISTINCT join but still scanned public.leads for
-- phone realism, and that seq scan alone blew the statement timeout (57014
-- at 8.5s). Every probe here is now either a catalog read or a LIMIT-bounded
-- peek, so the function cannot be the statement that times out:
--
--   * reltuples on both tables  -> pg_class lookup, no scan;
--   * 3 contacts               -> LIMIT stops the scan at 3 rows;
--   * whether an index exists on contacts.lead_place_id, because fulfil_order
--     joins on exactly that column -- if the index is missing the fulfilment
--     query degrades into a nested loop over the whole contacts table, which
--     is a real production problem worth knowing about independent of counts.
--
-- Read-only. Dropped in 035 alongside 032/033.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_counts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contacts  bigint := 0;
  v_leads     bigint := 0;
  v_samples   jsonb  := '[]'::jsonb;
  v_indexes   text   := '(none)';
BEGIN
  SELECT COALESCE(c.reltuples, 0)::bigint
    INTO v_contacts
    FROM pg_class c WHERE c.oid = 'public.contacts'::regclass;

  SELECT COALESCE(c.reltuples, 0)::bigint
    INTO v_leads
    FROM pg_class c WHERE c.oid = 'public.leads'::regclass;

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

  SELECT COALESCE(string_agg(indexname || ' (' || indexdef || ')', ' | '), '(none)')
    INTO v_indexes
    FROM pg_indexes
   WHERE schemaname = 'public' AND tablename = 'contacts';

  RETURN jsonb_build_object(
    'contacts_rows',   v_contacts,
    'leads_rows',      v_leads,
    'contact_indexes', v_indexes,
    'contact_samples', v_samples
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_counts() TO authenticated;

NOTIFY pgrst, 'reload schema';

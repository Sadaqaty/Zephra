-- LAAS 036 — WHAT FRACTION OF LEADS ACTUALLY CARRY CONTACT DATA?
--
-- Two facts are now established: fulfilment works end to end, and
-- public.contacts holds 19,918 rows of which 4,530 carry a real email or
-- phone. What is still unknown is the other source -- the leads table's own
-- phone/email/address columns -- because scanning 211k wide rows (343 MB)
-- with btrim/upper blew the statement timeout twice (032, 033).
--
-- So sample instead of scan. TABLESAMPLE SYSTEM reads ~2% of the pages
-- (~7 MB) regardless of table size, which is the difference between 8.5s of
-- timeout and a sub-second answer. Numbers below are per-sample counts;
-- multiply by ~50 for the population.
--
-- Also measured, because it decides whether a purchase is worth anything:
-- how many DISTINCT leads the contacts table covers at all, and how many of
-- the sampled leads actually pick up a contact row through the same
-- lead_place_id join fulfil_order uses. If that second number is near zero,
-- the vault is delivering records with nothing attached and the enrichment
-- pipeline -- not the order flow -- is the thing that needs work.
--
-- Read-only. Dropped in 037 along with every other diagnostic.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_lead_quality()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sampled          bigint := 0;
  v_real_phone       bigint := 0;
  v_real_email       bigint := 0;
  v_real_either      bigint := 0;
  v_with_contact_row bigint := 0;
  v_distinct_leads_covered bigint := 0;
  v_contact_rows     bigint := 0;
BEGIN
  -- How many distinct leads does the contacts table reach?
  SELECT count(DISTINCT lead_place_id), count(*)
    INTO v_distinct_leads_covered, v_contact_rows
    FROM public.contacts;

  -- ~2% of leads. The join uses the same predicate and the same index
  -- (idx_contacts_lead_place_id) as fulfill_order, so what it finds here is
  -- what fulfilment would attach.
  SELECT count(*),
         count(*) FILTER (WHERE phone IS NOT NULL
                             AND btrim(phone) <> ''
                             AND upper(btrim(phone)) <> 'N/A'),
         count(*) FILTER (WHERE email IS NOT NULL
                             AND btrim(email) <> ''
                             AND upper(btrim(email)) <> 'N/A'),
         count(*) FILTER (WHERE (phone IS NOT NULL
                                 AND btrim(phone) <> ''
                                 AND upper(btrim(phone)) <> 'N/A')
                             OR  (email IS NOT NULL
                                 AND btrim(email) <> ''
                                 AND upper(btrim(email)) <> 'N/A')),
         count(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM public.contacts c
                  WHERE c.lead_place_id = s.place_id))
    INTO v_sampled, v_real_phone, v_real_email, v_real_either, v_with_contact_row
    FROM (SELECT l.place_id, l.phone, l.email
            FROM public.leads l
           TABLESAMPLE SYSTEM (2)) s;

  RETURN jsonb_build_object(
    'sample_size',                 v_sampled,
    'leads_with_real_phone',       v_real_phone,
    'leads_with_real_email',       v_real_email,
    'leads_with_either',           v_real_either,
    'sampled_leads_with_contact',  v_with_contact_row,
    'distinct_leads_in_contacts',  v_distinct_leads_covered,
    'contact_rows',                v_contact_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_lead_quality() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_lead_quality() TO authenticated;

NOTIFY pgrst, 'reload schema';

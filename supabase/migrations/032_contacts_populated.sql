-- LAAS 032 — TEMPORARY: IS THE contacts TABLE ACTUALLY POPULATED?
--
-- Order #2 fulfilled and the vault returned phone/email/address for all 19
-- leads, but every value was the literal string "N/A" and the contacts array
-- built by fulfill_order was []. Two very different explanations:
--
--   a) the enrichment pipeline never wrote rows into public.contacts, so the
--      lateral join in fulfill_order has nothing to attach and the vault is
--      delivering "unlocked" records that are no more useful than the masked
--      ones -- a real product problem;
--   b) these particular Lahore leads genuinely have N/A in the source data
--      and contacts is populated elsewhere -- nothing to fix.
--
-- Counts answer it directly. Read-only, dropped in 033.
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
  v_matched      bigint := 0;
  v_samples      jsonb  := '[]'::jsonb;
BEGIN
  SELECT count(*) INTO v_contacts FROM public.contacts;
  SELECT count(*) INTO v_leads    FROM public.leads;

  -- Are lead-level phone values real, or the placeholder?
  SELECT count(*) FILTER (WHERE phone IS NOT NULL AND btrim(phone) <> ''
                          AND upper(btrim(phone)) <> 'N/A'),
         count(*) FILTER (WHERE phone IS NOT NULL AND upper(btrim(phone)) = 'N/A')
    INTO v_with_phone, v_phone_na
    FROM public.leads;

  -- How many leads have at least one contacts row hanging off them?
  SELECT count(DISTINCT l.id)
    INTO v_matched
    FROM public.leads l
    JOIN public.contacts c ON c.lead_place_id = l.place_id;

  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_samples
  FROM (
    SELECT jsonb_build_object('place_id', c.lead_place_id,
                              'name', c.name,
                              'email', c.email,
                              'phone', c.phone) AS x
      FROM public.contacts c LIMIT 3
  ) s;

  RETURN jsonb_build_object(
    'contacts_rows',        v_contacts,
    'leads_rows',           v_leads,
    'leads_with_real_phone', v_with_phone,
    'leads_phone_na',       v_phone_na,
    'leads_matched_to_contact', v_matched,
    'contact_samples',      v_samples
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_counts() TO authenticated;

NOTIFY pgrst, 'reload schema';

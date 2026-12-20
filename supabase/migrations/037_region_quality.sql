-- LAAS 037 — RESOLVE THE PHONE-DATA CONFLICT, USING THE GIST INDEX
--
-- Two measurements disagree:
--
--   * 036's TABLESAMPLE SYSTEM(2) said 4,330 of 4,511 sampled leads (96%)
--     carry a real phone;
--   * but every one of order #2's 19 delivered leads had phone = 'N/A'.
--
-- TABLESAMPLE samples *pages*, not rows, and this table was written by an
-- enrichment pipeline in batches. If batches are regional -- which the
-- order-2 result suggests -- then a uniform page sample over-represents
-- whichever region filled most of the disk and the 96% figure is an
-- artefact of clustering, not a property of the catalogue.
--
-- So measure per-region instead, with a predicate Postgres can answer from
-- the GIST index on geom rather than a 343 MB sequential scan (the scan is
-- what timed out in 032/033). Three regions, each bounded, each reporting
-- counts of genuinely usable values.
--
-- The masking in get_leads_in_bounds is untouched by this: it returns no
-- phone/email/address keys at all, which is why a check written against that
-- RPC reported "0 real phone" for Europe too. This reads the table directly
-- as SECURITY DEFINER, which is the only way to see the stored values.
--
-- Read-only. Dropped in 038 with every other diagnostic.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_region_quality()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb := '[]'::jsonb;
  v_region text;
  v_box    geometry;
  v_total  bigint;
  v_phone  bigint;
  v_email  bigint;
BEGIN
  FOR v_region, v_box IN
    SELECT * FROM (VALUES
      ('Pakistan',   ST_MakeEnvelope(64, 24, 72, 35, 4326)),
      ('UK',         ST_MakeEnvelope(-5, 50, 2, 58, 4326)),
      ('Central US', ST_MakeEnvelope(-100, 35, -90, 45, 4326))
    ) AS r(name, geom)
  LOOP
    -- Bounded by the GIST index on geom, then a filter over only the rows
    -- that actually fall inside the box.
    SELECT count(*),
           count(*) FILTER (WHERE l.phone IS NOT NULL
                               AND btrim(l.phone) <> ''
                               AND upper(btrim(l.phone)) <> 'N/A'),
           count(*) FILTER (WHERE l.email IS NOT NULL
                               AND btrim(l.email) <> ''
                               AND upper(btrim(l.email)) <> 'N/A')
      INTO v_total, v_phone, v_email
      FROM public.leads l
     WHERE l.geom && v_box
       AND ST_Intersects(l.geom, v_box);

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'region',        v_region,
      'total',         v_total,
      'with_phone',    v_phone,
      'with_email',    v_email,
      'pct_phone',     CASE WHEN v_total = 0 THEN 0
                            ELSE round(100.0 * v_phone / v_total, 1) END,
      'pct_email',     CASE WHEN v_total = 0 THEN 0
                            ELSE round(100.0 * v_email / v_total, 1) END
    ));
  END LOOP;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_region_quality() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_region_quality() TO authenticated;

NOTIFY pgrst, 'reload schema';

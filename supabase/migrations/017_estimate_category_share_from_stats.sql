-- LAAS 017 — COMPUTE THE CATEGORY SHARE OURSELVES INSTEAD OF TRUSTING BitmapOr
--
-- laas_diag_bounds() showed why the estimate was 43% high for
-- `bbox AND (standard_category = 'Dentist' OR main_category = 'Dentist')`:
--
--   Bitmap Heap Scan   rows=35330
--     ->  BitmapOr     rows=36834      <- assumes ZERO overlap
--           ->  idx_leads_standard_category rows=24722
--           ->  idx_leads_main_category     rows=12111
--
--   truth: 24699. The two branches describe almost exactly the same rows
--   (standard_category is derived from main_category), but PostgreSQL has to
--   assume independence for an OR and simply adds them: 24722 + 12111.
--
-- Fix: build the estimate ourselves from two numbers that ARE accurate --
--   est = (planner's bbox estimate) x (standard_category's own frequency)
-- Both come from statistics, so nothing is scanned:
--   * the bbox estimate is EXPLAIN, planning-only (~9 ms), and measured at
--     0.03% error worldwide / -7.5% on Turkey;
--   * the category frequency is pg_stats.most_common_freqs, i.e. a single
--     catalog row -- no heap access at all.
-- Multiplying them assumes location and category are independent, which is
-- far closer to the truth than summing two correlated OR branches.
--
-- Categories absent from the MCV list fall back to 1/n_distinct. That always
-- produces a SMALL estimate, which sends us down the exact-count path, and
-- there the planner sees the same small selectivity so it drives the query
-- off the category index -- fast either way.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.count_leads_in_bounds(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat     text   := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_where   text;
  v_line    text;
  v_bbox    bigint := 0;
  v_n       bigint := 0;
  v_got     boolean := false;
  v_exact   bigint := 0;
  v_pos     integer := 0;
  v_ndist   double precision := 0;
  v_nullfr  double precision := 0;
  v_freqs   double precision[] := ARRAY[]::double precision[];
  v_frac    double precision := 0.001;
  v_est     bigint := 0;
BEGIN
  IF v_cat IS NOT NULL AND v_cat = 'All Categories' THEN
    v_cat := NULL;
  END IF;

  -- Bbox predicate only: the category share is applied separately.
  v_where := format(
    'l.geom IS NOT NULL AND l.geom && ST_MakeEnvelope(%L::double precision, %L::double precision, %L::double precision, %L::double precision, 4326)',
    min_lng, min_lat, max_lng, max_lat);

  -- 1. Planner's bbox estimate. Planning only, no rows fetched (~9 ms).
  --    count(*) gives a two-level plan; the Aggregate's single child is the
  --    only node whose `rows=` already includes every filter.
  FOR v_line IN EXECUTE 'EXPLAIN SELECT count(*) FROM public.leads l WHERE ' || v_where LOOP
    v_n := COALESCE(substring(v_line FROM 'rows=(\d+)')::bigint, 0);
    IF (NOT v_got) AND position('->' in v_line) > 0 THEN
      v_bbox := v_n;
      v_got  := true;
    END IF;
  END LOOP;

  IF NOT v_got THEN
    RETURN 0;
  END IF;

  -- 2. How often does this category occur? One catalog row, no scan.
  IF v_cat IS NOT NULL THEN
    SELECT COALESCE(array_position(s.most_common_values::text[], v_cat), 0),
           COALESCE(s.n_distinct, 0),
           COALESCE(s.null_frac, 0),
           COALESCE(s.most_common_freqs, ARRAY[]::double precision[])
      INTO v_pos, v_ndist, v_nullfr, v_freqs
      FROM pg_stats s
     WHERE s.schemaname = 'public'
       AND s.tablename  = 'leads'
       AND s.attname    = 'standard_category';

    IF v_pos > 0 THEN
      v_frac := v_freqs[v_pos];
    ELSIF v_ndist = 0 THEN
      v_frac := 0.001;
    ELSIF v_ndist < 0 THEN          -- negative n_distinct means "fraction"
      v_frac := (-1.0 / v_ndist) * (1.0 - v_nullfr);
    ELSE
      v_frac := (1.0 / v_ndist) * (1.0 - v_nullfr);
    END IF;

    v_frac := GREATEST(LEAST(v_frac, 1.0), 0.0000001);
    v_est  := round(v_bbox * v_frac)::bigint;
  ELSE
    v_est := v_bbox;
  END IF;

  -- 3. Small viewport -> count exactly (index-driven, ~0.4 s at this size).
  --    Large viewport -> counting would read most of a 343 MB table
  --    (measured 9.5-21 s against a 3 s timeout), so return the estimate.
  IF v_est <= 1000 THEN
    IF v_cat IS NOT NULL THEN
      v_where := v_where || format(
        ' AND (l.standard_category = %L OR l.main_category = %L)', v_cat, v_cat);
    END IF;
    EXECUTE 'SELECT count(*) FROM public.leads l WHERE ' || v_where INTO v_exact;
    RETURN v_exact;
  END IF;

  RETURN v_est;
END;
$$;

GRANT EXECUTE ON FUNCTION public.count_leads_in_bounds(double precision, double precision, double precision, double precision, text)
  TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

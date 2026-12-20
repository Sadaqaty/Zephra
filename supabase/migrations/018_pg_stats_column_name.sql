-- LAAS 018 — pg_stats CALLS IT most_common_vals, NOT most_common_values
--
-- 017 failed with 42703 as soon as p_category was supplied:
--   hint: Perhaps you meant to reference the column "s.most_common_vals"
-- The view column is most_common_vals (array) alongside most_common_freqs
-- (float8[]). Both are aligned: position N in one matches position N in the
-- other, which is exactly what the lookup needs.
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
    SELECT COALESCE(array_position(s.most_common_vals::text[], v_cat), 0),
           COALESCE(s.n_distinct, 0),
           COALESCE(s.null_frac, 0),
           COALESCE(s.most_common_freqs, ARRAY[]::double precision[])
      INTO v_pos, v_ndist, v_nullfr, v_freqs
      FROM pg_catalog.pg_stats s
     WHERE s.schemaname = 'public'
       AND s.tablename  = 'leads'
       AND s.attname    = 'standard_category';

    IF v_pos > 0 AND v_pos <= array_length(v_freqs, 1) THEN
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

-- LAAS 019 — pg_stats.most_common_vals IS ANYARRAY: UNNEST IT INSTEAD
--
-- 018 failed with 42846 "cannot cast type anyarray to text[]". pg_stats
-- declares most_common_vals as anyarray (it holds whatever the column's own
-- element type is) and PostgreSQL will not cast that pseudo-type to text[]
-- in a static expression, even when the underlying column really is text.
--
-- unnest(anyarray, anyarray) WITH ORDINALITY sidesteps the cast: it hands
-- back the value, the matching frequency, and the 1-based position in one
-- go, and the position is what indexes into most_common_freqs.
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
  v_freq    double precision := NULL;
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

  -- 2. How often does this category occur? Catalog rows only, no heap access.
  --    v_freq is the MCV frequency when the category is a most-common value;
  --    otherwise it stays NULL and we fall back to 1/n_distinct.
  IF v_cat IS NOT NULL THEN
    SELECT COALESCE(u.ord, 0),
           COALESCE(s.n_distinct, 0),
           COALESCE(s.null_frac, 0),
           u.freq
      INTO v_pos, v_ndist, v_nullfr, v_freq
      FROM pg_catalog.pg_stats s
      LEFT JOIN LATERAL (
        SELECT x.ord, x.freq
          FROM unnest(s.most_common_vals, s.most_common_freqs)
               WITH ORDINALITY AS x(val, freq, ord)
         WHERE x.val::text = v_cat
         LIMIT 1
      ) u ON true
     WHERE s.schemaname = 'public'
       AND s.tablename  = 'leads'
       AND s.attname    = 'standard_category';

    IF v_freq IS NOT NULL THEN
      v_frac := v_freq;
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

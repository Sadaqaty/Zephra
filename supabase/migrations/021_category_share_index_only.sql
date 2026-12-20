-- LAAS 021 — GET THE CATEGORY SHARE FROM AN INDEX-ONLY COUNT, NOT pg_stats
--
-- 017/018/019/020 all tried to read most_common_freqs out of pg_stats and all
-- failed on the same fact: pg_stats declares most_common_vals as ANYARRAY
-- (it holds whatever element type the column has), so
--   * `::text[]`      -> 42846 cannot cast type anyarray to text[]
--   * unnest(...)     -> 42804 cannot determine element type of array
--   * array_position  -> 42883 function array_position(anyarray, text) does
--                        not exist (the pseudo-type cannot be bound)
--
-- There is a much better source anyway. idx_leads_standard_category is a
-- btree on a fully-visible table (relallvisible = relpages, confirmed), so
-- counting one category is an INDEX-ONLY SCAN over a few thousand index
-- tuples: ~0.3-0.5 s, and it is EXACT rather than an MCV guess.
--
--   frac  = exact_category_count / reltuples        (reltuples: instant)
--   est   = planner_bbox_estimate x frac
--
-- Measured: the planner's own bbox estimate is 0.03% off worldwide and -7.5%
-- on Turkey; the category share is now exact. Any category with no rows gets
-- frac = 0 -> est = 0 -> exact path -> returns 0.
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
  v_catn    bigint := 0;
  v_total   double precision := 0;
  v_frac    double precision := 0;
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

  -- 2. Exact category share. Index-only, no heap access.
  IF v_cat IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.leads WHERE standard_category = $1'
      INTO v_catn USING v_cat;

    SELECT COALESCE(c.reltuples, 0) INTO v_total
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace ns ON ns.oid = c.relnamespace
     WHERE ns.nspname = 'public' AND c.relname = 'leads';

    IF v_total > 0 AND v_catn > 0 THEN
      v_frac := v_catn / v_total;
      v_est  := round(v_bbox * v_frac)::bigint;
    ELSE
      v_est  := 0;   -- category does not exist: nothing can match
    END IF;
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

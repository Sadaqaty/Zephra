-- LAAS 041 — RE-APPLY 040 WITH THE GROUP BY FIX
--
-- 040 was pushed before the aggregate-inside-GROUP-BY fault was corrected,
-- and Supabase tracks applied migrations by filename, so editing 040 left
-- the database holding the broken body: grouping by jsonb_build_object(...)
-- put count(*) inside GROUP BY and raised 42803 "aggregate functions are
-- not allowed in GROUP BY". `db push` reported "up to date" and skipped it.
--
-- Same function, corrected: the rating bucket is computed in its own
-- subquery and only the finished bucket is grouped on.
--
-- Read-only. Dropped in 042 along with every other diagnostic.
-- ------------------------------------------------------------------------------

--
-- 039 was pushed before its rating comparison was corrected, and Supabase
-- tracks applied migrations by filename, so editing 039 in place left the
-- database holding the broken body: l.rating >= 4.5 compared TEXT to
-- numeric and raised 42883 "operator does not exist: text >= numeric".
-- `db push` then reported "Remote database is up to date" and skipped it.
--
-- Same function, corrected: rating is TEXT and also carries 'N/A', so every
-- comparison is guarded by a regex before the cast.
--
-- Read-only. Dropped in 041 along with every other diagnostic.
-- ------------------------------------------------------------------------------

--
-- Established so far:
--   * fulfilment works; order #2 delivered 19 leads, every one with
--     phone = 'N/A', email = 'N/A', address = 'N/A';
--   * but a direct regional count (037, second run) says 93.0% of Pakistan
--     leads carry a real phone, 18.4% a real email.
--
-- Those cannot both be true by chance -- drawing 19 N/A rows from a
-- population that is 93% real has probability ~0.07^19. So the selection is
-- biased, and the only thing that distinguishes these rows is the sort in
-- fulfil_order:
--
--     ORDER BY l.rating DESC NULLS LAST, l.id  LIMIT v_count
--
-- Hypothesis: the highest-rated rows in a region are the ones enriched from
-- a source that never collected phone/email, so paying customers are handed
-- the least useful slice of the catalogue while the good rows sit
-- unpurchased. If true it is a product defect, not a data defect -- the
-- platform is choosing badly on data that exists.
--
-- This replays that exact selection against the exact polygon order #2 used
-- and reports contact availability, then compares it against the same box
-- unsorted. Also reports how the sort key itself correlates, since that is
-- the variable under test.
--
-- Read-only. Dropped in 040 along with every other diagnostic.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_selection_quality()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- Order #2's polygon, verbatim from the create-order payload.
  v_poly    geometry := ST_SetSRID(ST_GeomFromGeoJSON(
                          '{"type":"Polygon","coordinates":[[[63.54492187500001,22.573438264572406],[72.11425781250001,22.573438264572406],[72.11425781250001,36.08462129606931],[63.54492187500001,36.08462129606931],[63.54492187500001,22.573438264572406]]]}'
                        ), 4326);
  v_total   bigint := 0;
  v_top     jsonb  := '[]'::jsonb;
  v_any     jsonb  := '[]'::jsonb;
  v_rated   jsonb  := '[]'::jsonb;
BEGIN
  -- How many rows are in the polygon at all?
  SELECT count(*)
    INTO v_total
    FROM public.leads l
   WHERE l.geom IS NOT NULL
     AND (ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
         OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography));

  -- (a) exactly what fulfil_order takes: top 19 by rating.
  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb)
    INTO v_top
  FROM (
    SELECT jsonb_build_object(
             'name',     left(l.name, 28),
             'rating',   l.rating,
             'phone_ok', l.phone IS NOT NULL AND btrim(l.phone) <> ''
                            AND upper(btrim(l.phone)) <> 'N/A',
             'email_ok', l.email IS NOT NULL AND btrim(l.email) <> ''
                            AND upper(btrim(l.email)) <> 'N/A'
           ) AS x
      FROM public.leads l
     WHERE l.geom IS NOT NULL
       AND ((ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
            OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography)))
     ORDER BY l.rating DESC NULLS LAST, l.id
     LIMIT 19
  ) s;

  -- (b) the same 19 rows without the sort: what a fair draw would give.
  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb)
    INTO v_any
  FROM (
    SELECT jsonb_build_object(
             'name',     left(l.name, 28),
             'rating',   l.rating,
             'phone_ok', l.phone IS NOT NULL AND btrim(l.phone) <> ''
                            AND upper(btrim(l.phone)) <> 'N/A',
             'email_ok', l.email IS NOT NULL AND btrim(l.email) <> ''
                            AND upper(btrim(l.email)) <> 'N/A'
           ) AS x
      FROM public.leads l
     WHERE l.geom IS NOT NULL
       AND ((ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
            OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography)))
     ORDER BY l.id
     LIMIT 19
  ) s;

  -- (c) contact availability bucketed by rating, across the whole polygon,
  --     which is the correlation the ORDER BY is exploiting if the
  --     hypothesis holds.
  -- l.rating is TEXT (values arrive as '4.5', but also 'N/A'), so every
  -- comparison must go through a guarded cast: l.rating >= 4.5 raised
  -- 42883 "operator does not exist: text >= numeric" on the first push.
  -- The bucket must be computed in its own subquery: grouping by
  -- jsonb_build_object(...) put the aggregate inside GROUP BY and raised
  -- 42803 "aggregate functions are not allowed in GROUP BY".
  SELECT COALESCE(jsonb_agg(x ORDER BY x->>'bucket'), '[]'::jsonb)
    INTO v_rated
  FROM (
    SELECT jsonb_build_object(
             'bucket',   b.bucket,
             'rows',     b.rows,
             'phone_pct', b.phone_pct,
             'email_pct', b.email_pct
           ) AS x
    FROM (
      SELECT CASE
               WHEN l.rating IS NULL                   THEN 'no rating'
               WHEN l.rating !~ '^[0-9]+(\.[0-9]+)?$'   THEN 'unrated / N-A'
               WHEN l.rating::numeric >= 4.5           THEN '4.5+'
               WHEN l.rating::numeric >= 4.0           THEN '4.0-4.4'
               ELSE 'below 4.0'
             END AS bucket,
             count(*) AS rows,
             round(100.0 * count(*) FILTER (
                     WHERE l.phone IS NOT NULL AND btrim(l.phone) <> ''
                           AND upper(btrim(l.phone)) <> 'N/A')
                   / NULLIF(count(*), 0), 1) AS phone_pct,
             round(100.0 * count(*) FILTER (
                     WHERE l.email IS NOT NULL AND btrim(l.email) <> ''
                           AND upper(btrim(l.email)) <> 'N/A')
                   / NULLIF(count(*), 0), 1) AS email_pct
        FROM public.leads l
       WHERE l.geom IS NOT NULL
         AND ((ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
              OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography)))
       GROUP BY 1
    ) b
  ) agg;

  RETURN jsonb_build_object(
    'rows_in_polygon',      v_total,
    'top19_by_rating',      v_top,
    'first19_unsorted',     v_any,
    'availability_by_rating', v_rated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_selection_quality() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_selection_quality() TO authenticated;

NOTIFY pgrst, 'reload schema';

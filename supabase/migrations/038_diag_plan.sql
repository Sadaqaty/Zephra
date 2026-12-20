-- LAAS 038 — WHY DOES AN INDEXED BBOX COUNT STILL TIME OUT?
--
-- 037 timed out (57014 at 8.4s) even though idx_leads_geom is a GIST index
-- and each region box should be a cheap index range scan. Rather than guess
-- again -- 032, 033 and 037 each burned a migration on a guess -- this
-- returns the plan itself plus the catalog facts that decide whether the
-- plan can be good at all:
--
--   * is idx_leads_geom valid, and is it on the column the predicate uses;
--   * how many rows fall in one small box, exactly, so we know whether the
--     box is simply too big to count under the timeout;
--   * EXPLAIN (ANALYZE, BUFFERS) of the exact predicate 037 ran, showing
--     whether Postgres uses the index, how many rows come back, and how many
--     buffers it reads to get them.
--
-- One region only, a deliberately small box (Lahore), so this function
-- itself cannot be the statement that times out.
--
-- Read-only. Dropped in 039 with every other diagnostic.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.laas_diag_plan()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_box   geometry := ST_MakeEnvelope(74, 31, 75, 32, 4326);
  v_idx   jsonb;
  v_total bigint   := 0;
  v_plan  text     := '';
  v_line  text;
BEGIN
  -- Index health. The subquery aggregates only indexes ON public.leads.
  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb)
    INTO v_idx
  FROM (
    SELECT jsonb_build_object(
             'name',   i.indexrelid::regclass::text,
             'valid',  i.indisvalid,
             'unique', i.indisunique,
             'cols',   (SELECT string_agg(a.attname, ',')
                          FROM pg_attribute a
                         WHERE a.attrelid = i.indrelid
                           AND a.attnum = ANY (i.indkey::int2[])),
             'def',    pg_get_indexdef(i.indexrelid)
           ) AS x
      FROM pg_index i
      JOIN pg_class t ON t.oid = i.indrelid
     WHERE t.relname = 'leads'
  ) s;

  -- Exact row count in the small box: how many rows must the plan touch?
  SELECT count(*)
    INTO v_total
    FROM public.leads l
   WHERE l.geom && v_box
     AND ST_Intersects(l.geom, v_box);

  -- The same query 037 ran, analysed, so we see real timings and buffers
  -- instead of estimates. FOR ... EXECUTE keeps each EXPLAIN line separate.
  FOR v_line IN
    EXECUTE 'EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) '
         || 'SELECT count(*), '
         || '       count(*) FILTER (WHERE l.phone IS NOT NULL '
         || '                           AND btrim(l.phone) <> '''' '
         || '                           AND upper(btrim(l.phone)) <> ''N/A'') '
         || '  FROM public.leads l '
         || ' WHERE l.geom && $1 AND ST_Intersects(l.geom, $1)'
    USING v_box
  LOOP
    v_plan := v_plan || v_line || E'\n';
  END LOOP;

  RETURN jsonb_build_object(
    'indexes',     v_idx,
    'rows_in_box', v_total,
    'plan',        v_plan
  );
END;
$$;

REVOKE ALL ON FUNCTION public.laas_diag_plan() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.laas_diag_plan() TO authenticated;

NOTIFY pgrst, 'reload schema';

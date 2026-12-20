-- LAAS 010 — MAKE get_map_stats FAST ENOUGH FOR THE 3s API STATEMENT TIMEOUT
--
-- Findings from the live project (211k rows, ~335 MB table, so EVERY full
-- scan reads ~23k pages from disk):
--   * count(*)                       176-535ms   acceptable
--   * count(DISTINCT category)       357-628ms   acceptable
--   * max(enriched_at)               13.1s -> 2s STILL a Seq Scan — the
--         planner will not use idx_leads_enriched_at for max(), so the whole
--         stats call blew the 3s timeout.
--   * count_leads_in_bounds(big bbox) 1127ms -> 89ms after ANALYZE (GiST
--         bitmap scan). Stale geometry statistics were the cause; autoanalyze
--         now keeps them fresh.
--
-- Fix: an index whose ordering matches an explicit "ORDER BY ... DESC NULLS
-- LAST LIMIT 1" (a max() cannot be pushed into an index scan, but an ordered
-- LIMIT can), so the last-enriched timestamp costs one index page instead of
-- a 335 MB scan.
-- ------------------------------------------------------------------------------

-- 1. Correctly ordered index (NULLS LAST so NULLs never win the LIMIT).
DROP INDEX IF EXISTS public.idx_leads_enriched_at;
CREATE INDEX IF NOT EXISTS idx_leads_enriched_at
  ON public.leads (enriched_at DESC NULLS LAST);

-- 2. Rewrite the stats function around index-friendly expressions.
CREATE OR REPLACE FUNCTION public.get_map_stats()
RETURNS TABLE (total_leads bigint, category_count bigint, last_enriched_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT count(*) FROM public.leads)                        AS total_leads,
    (SELECT count(DISTINCT NULLIF(btrim(standard_category), ''))
       FROM public.leads
      WHERE standard_category IS NOT NULL
        AND btrim(standard_category) <> ''
        AND btrim(standard_category) <> 'N/A')                 AS category_count,
    (SELECT enriched_at FROM public.leads
      WHERE enriched_at IS NOT NULL
      ORDER BY enriched_at DESC NULLS LAST
      LIMIT 1)                                                 AS last_enriched_at;
$$;

-- 3. Same treatment for the polygon count used by the fence preview: make
--    sure ANALYZE has run so the GiST index is actually chosen.
ANALYZE public.leads;

NOTIFY pgrst, 'reload schema';

-- ==============================================================================
-- LAAS 001 — IMMEDIATE SECURITY LOCKDOWN FOR leads & contacts
-- Run this FIRST in the Supabase SQL Editor.
--
-- WHY: RLS was disabled on public.leads and public.contacts, so the PUBLIC anon
-- key could SELECT / INSERT / UPDATE / DELETE all 211k+ leads and 19,918 contacts,
-- including phone numbers, emails, addresses and LinkedIn profiles.
--
-- AFTER THIS RUNS:
--   * No client can touch leads/contacts directly.
--   * Clients read MASKED lead data only, through the SECURITY DEFINER RPCs below.
--   * Unmasked contact data is only ever delivered into order_leads (paid orders).
--   * Your ingestion pipeline MUST switch to the service_role key, or use the
--     `ingest-leads` Edge Function (which uses service_role internally).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- ------------------------------------------------------------------------------
-- 1. DROP EVERY EXISTING POLICY (names are unknown, so drop them all dynamically)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('leads', 'contacts')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
    RAISE NOTICE 'Dropped policy % on %.%', pol.policyname, 'public', pol.tablename;
  END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 2. ENABLE RLS WITH ZERO POLICIES = DENY EVERYTHING
--    (Do NOT use FORCE ROW LEVEL SECURITY: the table owner `postgres` must keep
--     access so SECURITY DEFINER RPCs can serve masked data.)
-- ------------------------------------------------------------------------------
ALTER TABLE public.leads    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 3. DEFENCE IN DEPTH — revoke the grants PostgREST relies on
-- ------------------------------------------------------------------------------
REVOKE ALL ON public.leads    FROM anon, authenticated;
REVOKE ALL ON public.contacts FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 4. SPATIAL COLUMN: leads.geom (was never created)
--    latitude / longitude are stored as TEXT and may contain junk, so cast safely.
-- ------------------------------------------------------------------------------
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);

UPDATE public.leads
SET geom = ST_SetSRID(
             ST_MakePoint(longitude::double precision, latitude::double precision),
             4326
           )
WHERE geom IS NULL
  AND longitude IS NOT NULL
  AND latitude  IS NOT NULL
  AND longitude ~ '^-?[0-9]+(\.[0-9]+)?$'
  AND latitude  ~ '^-?[0-9]+(\.[0-9]+)?$';

CREATE INDEX IF NOT EXISTS idx_leads_geom ON public.leads USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_leads_standard_category ON public.leads (standard_category);
CREATE INDEX IF NOT EXISTS idx_leads_main_category     ON public.leads (main_category);
CREATE INDEX IF NOT EXISTS idx_contacts_lead_place_id  ON public.contacts (lead_place_id);

-- ------------------------------------------------------------------------------
-- 5. KEEP geom IN SYNC when your enrichment pipeline writes lat/lng
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.leads_sync_geom()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.latitude  ~ '^-?[0-9]+(\.[0-9]+)?$'
 AND NEW.longitude ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    NEW.geom := ST_SetSRID(
                  ST_MakePoint(NEW.longitude::double precision, NEW.latitude::double precision),
                  4326
                );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_sync_geom ON public.leads;
CREATE TRIGGER trg_leads_sync_geom
  BEFORE INSERT OR UPDATE OF latitude, longitude
  ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.leads_sync_geom();

-- ------------------------------------------------------------------------------
-- 6. MASKED READ APIS (SECURITY DEFINER so they can read the locked-down table)
--    ⚠️ These must NEVER return phone / email / address / linkedin / owner_name.
-- ------------------------------------------------------------------------------

-- 6a. Bounded map query for clustering. Returns public-facing fields ONLY.
CREATE OR REPLACE FUNCTION public.get_leads_in_bounds(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text    DEFAULT NULL,
  p_limit    integer DEFAULT 1000
)
RETURNS TABLE (
  id                bigint,
  place_id          text,
  name              text,
  main_category     text,
  standard_category text,
  rating            text,
  reviews           text,
  latitude          text,
  longitude         text,
  city              text,
  country           text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    l.id,
    l.place_id,
    l.name,
    l.main_category,
    l.standard_category,
    l.rating,
    l.reviews,
    l.latitude,
    l.longitude,
    l.city,
    l.country
  FROM public.leads l
  WHERE l.geom IS NOT NULL
    AND l.geom && ST_MakeEnvelope(min_lng, min_lat, max_lng, max_lat, 4326)
    AND (
      p_category IS NULL
      OR p_category = ''
      OR l.standard_category = p_category
      OR l.main_category     = p_category
    )
  ORDER BY l.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 1000), 1), 5000);
$$;

-- 6b. Category facets for the filter dropdown (run once per page load).
CREATE OR REPLACE FUNCTION public.get_lead_categories()
RETURNS TABLE (category text, lead_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NULLIF(btrim(l.standard_category), '') AS category,
         count(*) AS lead_count
  FROM public.leads l
  WHERE l.standard_category IS NOT NULL
    AND btrim(l.standard_category) <> ''
    AND btrim(l.standard_category) <> 'N/A'
  GROUP BY 1
  ORDER BY lead_count DESC;
$$;

-- 6c. Headline stats for the UI.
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
    (SELECT max(enriched_at) FROM public.leads)                AS last_enriched_at;$$;

-- 6d. Fast exact count for the current map viewport (GiST index only).
CREATE OR REPLACE FUNCTION public.count_leads_in_bounds(
  min_lat    double precision,
  min_lng    double precision,
  max_lat    double precision,
  max_lng    double precision,
  p_category text DEFAULT NULL
)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)
  FROM public.leads l
  WHERE l.geom IS NOT NULL
    AND l.geom && ST_MakeEnvelope(min_lng, min_lat, max_lng, max_lat, 4326)
    AND (
      p_category IS NULL
      OR btrim(p_category) = ''
      OR btrim(p_category) = 'All Categories'
      OR l.standard_category = p_category
      OR l.main_category     = p_category
    );
$$;

-- 6e. How many leads fall inside a polygon the user is about to save.
CREATE OR REPLACE FUNCTION public.count_leads_in_polygon(p_geojson jsonb)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poly   geometry;
  v_result bigint;
BEGIN
  IF p_geojson IS NULL THEN
    RETURN 0;
  END IF;

  BEGIN
    v_poly := ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(p_geojson::text), 4326));
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Invalid GeoJSON polygon';
  END;

  -- Fast GiST bbox prefilter. A rectangular fence's bbox test is already exact,
  -- so the spheroid point-in-polygon only runs for genuinely drawn shapes.
  SELECT count(*)
  INTO v_result
  FROM public.leads l
  WHERE l.geom IS NOT NULL
    AND l.geom && v_poly
    AND (
      ST_Equals(v_poly, ST_Envelope(v_poly))
      OR ST_Covers(v_poly::geography, l.geom::geography)
    );

  RETURN COALESCE(v_result, 0);
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. GRANTS — clients may execute the RPCs, nothing else
-- ------------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.get_leads_in_bounds(double precision, double precision, double precision, double precision, text, integer)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_lead_categories()  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_map_stats()        TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_leads_in_bounds(double precision, double precision, double precision, double precision, text)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_leads_in_polygon(jsonb) TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. CLEANUP + reload PostgREST schema cache
-- ------------------------------------------------------------------------------
DELETE FROM public.leads WHERE place_id = '__SECURITY_AUDIT_TEST__';

NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------------------------
-- VERIFICATION (run these after applying):
--   SELECT relname, relrowsecurity, relforcerowsecurity
--     FROM pg_class WHERE oid = 'public.leads'::regclass;
--   -- expect relrowsecurity = true
--   -- Then from the app: a REST call to /rest/v1/leads should return 401/403.
-- ==============================================================================

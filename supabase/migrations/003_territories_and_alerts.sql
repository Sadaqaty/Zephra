-- ==============================================================================
-- LAAS 003 — DIGITAL TERRITORIES + LEAD ALERT ENGINE
-- Run AFTER 002_platform_schema.sql
--
-- HOW IT WORKS
--   1. A user draws a polygon fence on the map. The client stores it as GeoJSON.
--   2. A trigger converts GeoJSON -> PostGIS geography and validates it.
--   3. Every time a NEW lead is inserted (your enrichment pipeline), a trigger
--      point-in-polygon tests it against all active territories.
--   4. Matches are written to lead_alerts as 'pending'.
--   5. The `send-territory-alerts` Edge Function batches pending alerts, emails
--      each owner via Resend, and marks them 'sent'.
--
-- NOTE: lead_alerts.lead_snapshot is DELIBERATELY MASKED (no phone/email).
--       Contact details are only ever unlocked through a paid order.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- ------------------------------------------------------------------------------
-- 1. TERRITORIES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.territories (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name            text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 120),
  description     text,
  category_filter text,
  geojson         jsonb NOT NULL,
  geom            geography(Polygon, 4326),
  area_sq_km      numeric(14,3) DEFAULT 0,
  is_active       boolean NOT NULL DEFAULT true,
  notify_email    boolean NOT NULL DEFAULT true,
  lead_count      integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 2. LEAD ALERTS (one row per territory x lead, deduped by UNIQUE constraint)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_alerts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  territory_id uuid NOT NULL REFERENCES public.territories(id) ON DELETE CASCADE,
  lead_id      bigint NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL,
  status       text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','sending','sent','failed','skipped')),
  attempts     integer NOT NULL DEFAULT 0,
  lead_snapshot jsonb NOT NULL,
  email_sent_at timestamptz,
  error        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (territory_id, lead_id)
);

-- ------------------------------------------------------------------------------
-- 3. VALIDATE + CONVERT GeoJSON -> geography
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.territories_sync_geom()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_geom   geometry;
  v_source jsonb;
  v_ring   geometry;
BEGIN
  IF NEW.geojson IS NULL OR NEW.geojson::text IN ('null', '') THEN
    RAISE EXCEPTION 'A territory polygon is required';
  END IF;

  -- Accept either a bare geometry or a full GeoJSON Feature.
  v_source := CASE
                WHEN NEW.geojson ? 'geometry' THEN NEW.geojson->'geometry'
                ELSE NEW.geojson
              END;

  BEGIN
    v_geom := ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(v_source::text), 4326));
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Could not parse territory polygon: %', SQLERRM;
  END;

  IF ST_IsEmpty(v_geom) THEN
    RAISE EXCEPTION 'Territory polygon is empty';
  END IF;

  IF ST_GeometryType(v_geom) <> 'ST_Polygon' THEN
    RAISE EXCEPTION 'Territory must be a single Polygon (got %)', ST_GeometryType(v_geom);
  END IF;

  v_ring := ST_ExteriorRing(v_geom);
  IF ST_NPoints(v_ring) < 4 THEN
    RAISE EXCEPTION 'A territory needs at least 3 vertices';
  END IF;

  -- Close the ring if the client forgot to.
  IF NOT ST_IsClosed(v_ring) THEN
    v_geom := ST_MakePolygon(ST_AddPoint(v_ring, ST_StartPoint(v_ring)));
  END IF;

  IF NOT ST_IsValid(v_geom) THEN
    -- Self-intersecting ring (figure-eight). Try a repair, else reject.
    v_geom := ST_MakeValid(v_geom);
    IF v_geom IS NULL OR ST_IsEmpty(v_geom) OR ST_GeometryType(v_geom) <> 'ST_Polygon' THEN
      RAISE EXCEPTION 'Polygon is self-intersecting — please redraw the fence';
    END IF;
  END IF;

  NEW.geom := v_geom::geography;
  NEW.area_sq_km := ROUND((ST_Area(NEW.geom) / 1000000.0)::numeric, 3);
  NEW.updated_at := now();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_territories_sync_geom ON public.territories;
CREATE TRIGGER trg_territories_sync_geom
  BEFORE INSERT OR UPDATE OF geojson
  ON public.territories
  FOR EACH ROW
  EXECUTE FUNCTION public.territories_sync_geom();

-- ------------------------------------------------------------------------------
-- 4. MATCH EVERY NEW LEAD AGAINST ALL ACTIVE TERRITORIES
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_territory_leads()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.geom IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.lead_alerts (territory_id, lead_id, user_id, lead_snapshot)
  SELECT
    t.id,
    NEW.id,
    t.user_id,
    jsonb_build_object(
      'id',               NEW.id,
      'place_id',         NEW.place_id,
      'name',             NEW.name,
      'main_category',    NEW.main_category,
      'standard_category',NEW.standard_category,
      'city',             NEW.city,
      'country',          NEW.country,
      'rating',           NEW.rating,
      'reviews',          NEW.reviews,
      'latitude',         NEW.latitude,
      'longitude',        NEW.longitude,
      'address',          NULL,   -- masked: unlock only via paid order
      'phone',            NULL,
      'email',            NULL
    )
  FROM public.territories t
  WHERE t.is_active
    AND t.notify_email
    AND t.geom IS NOT NULL
    AND ST_Covers(t.geom, NEW.geom::geography)
    AND (
      t.category_filter IS NULL
      OR btrim(t.category_filter) = ''
      OR t.category_filter = NEW.standard_category
      OR t.category_filter = NEW.main_category
    )
  ON CONFLICT (territory_id, lead_id) DO NOTHING;

  -- Keep a cached count so the UI is fast.
  UPDATE public.territories t
  SET lead_count = (
        SELECT count(*) FROM public.lead_alerts a WHERE a.territory_id = t.id
      )
  WHERE t.id IN (
        SELECT territory_id FROM public.lead_alerts
        WHERE lead_id = NEW.id
      );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_match_territory_leads ON public.leads;
CREATE TRIGGER trg_match_territory_leads
  AFTER INSERT ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.match_territory_leads();

-- ------------------------------------------------------------------------------
-- 5. INDEXES
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_territories_user    ON public.territories(user_id);
CREATE INDEX IF NOT EXISTS idx_territories_geom    ON public.territories USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_territories_active  ON public.territories(is_active) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_lead_alerts_user    ON public.lead_alerts(user_id, status);
CREATE INDEX IF NOT EXISTS idx_lead_alerts_status  ON public.lead_alerts(status) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_lead_alerts_terr    ON public.lead_alerts(territory_id);
CREATE INDEX IF NOT EXISTS idx_lead_alerts_lead    ON public.lead_alerts(lead_id);

-- ------------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY — territories are strictly owner-only.
--    A rival must never be able to see, enumerate or detect your fences.
-- ------------------------------------------------------------------------------
ALTER TABLE public.territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "territory_all_own" ON public.territories;
CREATE POLICY "territory_all_own" ON public.territories
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND user_id IS NOT NULL);

DROP POLICY IF EXISTS "alert_select_own" ON public.lead_alerts;
CREATE POLICY "alert_select_own" ON public.lead_alerts
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "alert_update_own" ON public.lead_alerts;
CREATE POLICY "alert_update_own" ON public.lead_alerts
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- No INSERT policy: alerts are written only by the SECURITY DEFINER trigger.
-- No DELETE policy: cleanup is server-side only (prevents alert tampering).

REVOKE ALL ON public.territories FROM anon;
REVOKE ALL ON public.lead_alerts FROM anon;

-- ------------------------------------------------------------------------------
-- 7. READ APIS FOR THE UI
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_territories()
RETURNS TABLE (
  id              uuid,
  name            text,
  description     text,
  category_filter text,
  geojson         jsonb,
  area_sq_km      numeric,
  is_active       boolean,
  notify_email    boolean,
  pending_alerts  bigint,
  total_alerts    bigint,
  created_at      timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.name,
    t.description,
    t.category_filter,
    t.geojson,
    t.area_sq_km,
    t.is_active,
    t.notify_email,
    (SELECT count(*) FROM public.lead_alerts a
      WHERE a.territory_id = t.id AND a.status = 'pending') AS pending_alerts,
    (SELECT count(*) FROM public.lead_alerts a
      WHERE a.territory_id = t.id)                          AS total_alerts,
    t.created_at
  FROM public.territories t
  WHERE t.user_id = auth.uid()
  ORDER BY t.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_my_alerts(p_limit integer DEFAULT 50)
RETURNS TABLE (
  id                text,
  territory_id      uuid,
  territory_name    text,
  status            text,
  lead_name         text,
  lead_category     text,
  lead_city         text,
  lead_country      text,
  email_sent_at     timestamptz,
  created_at        timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id::text,
    a.territory_id,
    t.name,
    a.status,
    a.lead_snapshot->>'name',
    COALESCE(a.lead_snapshot->>'standard_category', a.lead_snapshot->>'main_category'),
    a.lead_snapshot->>'city',
    a.lead_snapshot->>'country',
    a.email_sent_at,
    a.created_at
  FROM public.lead_alerts a
  JOIN public.territories t ON t.id = a.territory_id
  WHERE a.user_id = auth.uid()
  ORDER BY a.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 500);
$$;

GRANT EXECUTE ON FUNCTION public.get_my_territories()        TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_alerts(integer)      TO authenticated;
GRANT EXECUTE ON FUNCTION public.count_leads_in_polygon(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

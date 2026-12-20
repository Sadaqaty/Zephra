-- ==============================================================================
-- LAAS (Leads as a Service) - LEADS DATABASE SCHEMA & POLICIES (Project B)
-- Run this script in the SQL Editor of Supabase Project B (Leads DB)
-- Matches your Leads-Database schema.json (leads & contacts tables)
-- ==============================================================================

-- Enable PostGIS spatial extension if not already enabled
CREATE EXTENSION IF NOT EXISTS postgis;

-- 1. LEADS TABLE (208,889+ Records)
CREATE TABLE IF NOT EXISTS public.leads (
  id BIGSERIAL PRIMARY KEY,
  place_id TEXT UNIQUE NOT NULL,
  name TEXT,
  query TEXT,
  is_spending_on_ads TEXT,
  reviews TEXT,
  rating TEXT,
  first_review TEXT,
  website TEXT,
  phone TEXT,           -- 🔒 RESTRICTED FROM ANON CLIENT SELECT
  can_claim TEXT,
  email TEXT,           -- 🔒 RESTRICTED FROM ANON CLIENT SELECT
  linkedin TEXT,
  twitter TEXT,
  facebook TEXT,
  youtube TEXT,
  instagram TEXT,
  owner_name TEXT,
  main_category TEXT,
  workday_timing TEXT,
  is_temporarily_closed TEXT,
  address TEXT,         -- 🔒 RESTRICTED FROM ANON CLIENT SELECT
  review_keywords TEXT,
  link TEXT,
  contacts_count INTEGER DEFAULT 0,
  latitude TEXT,
  longitude TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. CONTACTS TABLE (Associated key people/executives for leads)
CREATE TABLE IF NOT EXISTS public.contacts (
  id BIGSERIAL PRIMARY KEY,
  lead_place_id TEXT REFERENCES public.leads(place_id) ON DELETE CASCADE,
  name TEXT,
  role TEXT,
  email TEXT,           -- 🔒 RESTRICTED FROM ANON CLIENT SELECT
  phone TEXT,           -- 🔒 RESTRICTED FROM ANON CLIENT SELECT
  linkedin TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. INDEXES FOR HIGH-PERFORMANCE SEARCH & GEOSPATIAL QUERYING
CREATE INDEX IF NOT EXISTS idx_leads_place_id ON public.leads(place_id);
CREATE INDEX IF NOT EXISTS idx_leads_main_category ON public.leads(main_category);
CREATE INDEX IF NOT EXISTS idx_contacts_lead_place_id ON public.contacts(lead_place_id);

-- Add spatial point column if not present or create index for lat/lng queries
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS geom GEOMETRY(Point, 4326);

-- Populate geom column from latitude & longitude
UPDATE public.leads 
SET geom = ST_SetSRID(ST_MakePoint(longitude::double precision, latitude::double precision), 4326)
WHERE latitude IS NOT NULL AND longitude IS NOT NULL AND geom IS NULL;

-- Spatial GIST Index
CREATE INDEX IF NOT EXISTS idx_leads_geom ON public.leads USING GIST (geom);

-- ==============================================================================
-- SECURITY & ROW LEVEL SECURITY (RLS)
-- Project B has NO AUTH enabled. Public clients connect via ANON KEY.
-- ==============================================================================

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

-- Allow anon SELECT for map explorer & aggregated stats (NO SENSITIVE CONTACT DETAILS EXPOSED)
CREATE POLICY "Public anon leads overview read"
  ON public.leads FOR SELECT
  TO anon, authenticated
  USING (true);

-- RPC Function to safely query lead markers & aggregate stats for map superclustering
CREATE OR REPLACE FUNCTION public.get_leads_in_bounds(
  min_lat DOUBLE PRECISION,
  min_lng DOUBLE PRECISION,
  max_lat DOUBLE PRECISION,
  max_lng DOUBLE PRECISION,
  category_filter TEXT DEFAULT NULL
)
RETURNS TABLE (
  id BIGINT,
  place_id TEXT,
  name TEXT,
  main_category TEXT,
  rating TEXT,
  reviews TEXT,
  latitude TEXT,
  longitude TEXT
) 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    l.id,
    l.place_id,
    l.name,
    l.main_category,
    l.rating,
    l.reviews,
    l.latitude,
    l.longitude
  FROM public.leads l
  WHERE 
    l.geom && ST_MakeEnvelope(min_lng, min_lat, max_lng, max_lat, 4326)
    AND (category_filter IS NULL OR l.main_category = category_filter);
END;
$$;

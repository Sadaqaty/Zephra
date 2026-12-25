-- LAAS 052 — indexes for location lookup performance
--
-- get_countries() and get_cities() run DISTINCT over the leads table.
-- Without indexes on country/city, these seq-scan + sort 211k rows and
-- blow the 3s statement timeout. Add btree indexes so the DISTINCT can
-- use index-only scans.
-- ==============================================================================

CREATE INDEX IF NOT EXISTS idx_leads_country ON public.leads (country);
CREATE INDEX IF NOT EXISTS idx_leads_city ON public.leads (city);
CREATE INDEX IF NOT EXISTS idx_leads_country_city ON public.leads (country, city);

-- Also give the location-bound functions a comfortable timeout so a dense
-- country like Pakistan (tens of thousands of rows) computes its bbox quickly.
ALTER FUNCTION public.get_location_bounds(text, text) SET statement_timeout = '60s';
ALTER FUNCTION public.get_countries() SET statement_timeout = '60s';
ALTER FUNCTION public.get_cities(text) SET statement_timeout = '60s';

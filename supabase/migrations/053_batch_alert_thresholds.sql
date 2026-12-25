-- LAAS 053 — BATCH EMAIL ALERT THRESHOLDS
--
-- Adds `notify_threshold` to territories so users can choose when to be
-- emailed (25, 50, 100, 1000 leads, or NULL = disabled). Alerts still
-- accumulate per lead, but the send function only emails a territory when
-- its pending count reaches the threshold.
-- ==============================================================================

ALTER TABLE public.territories
  ADD COLUMN IF NOT EXISTS notify_threshold integer;

COMMENT ON COLUMN public.territories.notify_threshold IS
  'Email alert batch threshold: 25, 50, 100, or 1000. NULL means email alerts are disabled for this territory.';

-- Also track how many leads have already been notified, so the pending count
-- can be measured against the threshold accurately.
ALTER TABLE public.territories
  ADD COLUMN IF NOT EXISTS notified_count integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.territories.notified_count IS
  'Number of leads already included in sent alert emails for this territory.';

CREATE INDEX IF NOT EXISTS idx_territories_notify_threshold
  ON public.territories (notify_threshold) WHERE notify_threshold IS NOT NULL;

-- ------------------------------------------------------------------------------
-- Update get_my_territories to expose the new columns
--   (must DROP first because return type changed — CREATE OR REPLACE can't do that)
-- ------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_my_territories();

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
  notify_threshold integer,
  notified_count  integer,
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
    t.notify_threshold,
    t.notified_count,
    (SELECT count(*) FROM public.lead_alerts a
      WHERE a.territory_id = t.id AND a.status = 'pending') AS pending_alerts,
    (SELECT count(*) FROM public.lead_alerts a
      WHERE a.territory_id = t.id)                          AS total_alerts,
    t.created_at
  FROM public.territories t
  WHERE t.user_id = auth.uid()
  ORDER BY t.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_territories() TO authenticated;

NOTIFY pgrst, 'reload schema';

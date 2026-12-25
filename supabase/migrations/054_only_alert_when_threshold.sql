-- LAAS 054 — ONLY ACCUMULATE ALERTS WHEN A THRESHOLD IS SET
--
-- The match_territory_leads trigger previously created a lead_alert for every
-- matching lead whenever notify_email was true. With batch thresholds, alerts
-- should only accumulate when notify_threshold is explicitly set (25/50/100/
-- 1000). When NULL, email alerts are disabled and no alerts are written.
-- ==============================================================================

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
    AND t.notify_threshold IS NOT NULL          -- batch threshold must be set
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

NOTIFY pgrst, 'reload schema';

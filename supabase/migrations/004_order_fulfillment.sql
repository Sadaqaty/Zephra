-- ==============================================================================
-- LAAS 004 — ORDER FULFILLMENT + AVAILABILITY (server-side only)
-- Run AFTER 003_territories_and_alerts.sql
--
-- These functions are SECURITY DEFINER (owner: postgres, the table owner) so they
-- can read the locked-down `leads` table. They are REVOKE'd from anon and
-- authenticated, so ONLY Edge Functions holding the service_role key can run them.
--
-- This is the single choke point that turns a paid order into unlocked leads.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. AVAILABILITY — used by the UI to show "X leads match" before you buy
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.count_available_leads(
  p_category text DEFAULT NULL,
  p_geojson  jsonb DEFAULT NULL
)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poly  geometry := NULL;
  v_count bigint;
BEGIN
  IF p_geojson IS NOT NULL AND p_geojson::text NOT IN ('null', '') THEN
    BEGIN
      v_poly := ST_Force2D(ST_SetSRID(
        ST_GeomFromGeoJSON(
          CASE WHEN p_geojson ? 'geometry'
               THEN p_geojson->'geometry'
               ELSE p_geojson
          END::text
        ), 4326));
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Invalid area polygon';
    END;
  END IF;

  SELECT count(*)
  INTO v_count
  FROM public.leads l
  WHERE (
          p_category IS NULL OR btrim(p_category) = ''
          OR btrim(p_category) = 'All Categories'
          OR l.standard_category = p_category
          OR l.main_category     = p_category
        )
    AND (
          v_poly IS NULL
          OR l.geom IS NULL
          OR (
            -- A rectangular fence's bbox test IS the exact test, so skip the
            -- expensive geography round-trip (matters at 211k+ rows).
            (ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
            OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography))
          )
        );

  RETURN COALESCE(v_count, 0);
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. FULFILL AN ORDER — the ONLY path to unmasked contact data
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fulfill_order(p_order_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  o           public.orders%ROWTYPE;
  v_cat       text;
  v_count     integer;
  v_delivered integer := 0;
  v_poly      geometry := NULL;
BEGIN
  SELECT * INTO o
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % not found', p_order_id;
  END IF;

  IF o.status IN ('fulfilled', 'delivered') THEN
    RETURN jsonb_build_object(
      'ok', true, 'already_fulfilled', true,
      'order_id', o.id, 'delivered', o.total_leads
    );
  END IF;

  IF o.payment_verified_at IS NULL THEN
    RAISE EXCEPTION 'Order % has no verified payment', p_order_id;
  END IF;

  v_cat   := o.filters_applied->>'category';
  v_count := GREATEST(COALESCE(o.requested_leads, 0), 0);

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Order % has no requested lead count', p_order_id;
  END IF;

  IF o.polygon_geojson IS NOT NULL AND o.polygon_geojson::text NOT IN ('null', '') THEN
    v_poly := ST_Force2D(ST_SetSRID(
      ST_GeomFromGeoJSON(
        CASE WHEN o.polygon_geojson ? 'geometry'
             THEN o.polygon_geojson->'geometry'
             ELSE o.polygon_geojson
        END::text
      ), 4326));
  END IF;

  -- Replace any partial previous attempt (idempotent retry).
  DELETE FROM public.order_leads WHERE order_id = p_order_id;

  WITH selected AS (
    SELECT l.*
    FROM public.leads l
    WHERE (
            v_cat IS NULL OR btrim(v_cat) = ''
            OR btrim(v_cat) = 'All Categories'
            OR l.standard_category = v_cat
            OR l.main_category     = v_cat
          )
      AND (
            v_poly IS NULL
            OR l.geom IS NULL
            OR (
              (ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
              OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography))
            )
          )
    ORDER BY l.rating DESC NULLS LAST, l.id
    LIMIT v_count
  )
  INSERT INTO public.order_leads (order_id, lead_id, lead_snapshot)
  SELECT
    p_order_id,
    s.id,
    to_jsonb(s) - 'geom'
      || jsonb_build_object(
           'contacts',
           COALESCE(
             (
               SELECT jsonb_agg(jsonb_build_object(
                        'name',    c.name,
                        'role',    c.role,
                        'email',   c.email,
                        'phone',   c.phone,
                        'linkedin',c.linkedin
                      ))
               FROM public.contacts c
               WHERE c.lead_place_id = s.place_id
             ),
             '[]'::jsonb
           ),
           'unlocked_at', now()
         )
  FROM selected s
  ON CONFLICT (order_id, lead_id) DO NOTHING;

  GET DIAGNOSTICS v_delivered = ROW_COUNT;

  -- Bill for what was actually delivered (never more than requested).
  UPDATE public.orders
  SET requested_leads = LEAST(requested_leads, v_delivered),
      total_leads     = v_delivered,
      status          = 'fulfilled',
      delivered_at    = now(),
      fulfillment_deadline = COALESCE(fulfillment_deadline, now() + interval '15 minutes')
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'ok',           true,
    'order_id',     p_order_id,
    'requested',    v_count,
    'delivered',    v_delivered,
    'status',       'fulfilled'
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. GRANTS — service_role ONLY. Clients are locked out completely.
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.count_available_leads(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fulfill_order(bigint)               FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.count_available_leads(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fulfill_order(bigint)               TO service_role;

NOTIFY pgrst, 'reload schema';

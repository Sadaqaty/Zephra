-- LAAS 043 — CLOSE THE NULL-GEOMETRY BYPASS IN THE ORDER PIPELINE
--
-- PROVEN BY 042: order #2 was placed against a Pakistan polygon
-- (63.54-72.11 E, 22.57-36.08 N) and delivered 19 leads, every single one
-- with geom IS NULL, latitude NULL, longitude NULL -- including 'Brisbane',
-- 'Jumeirah Lakes Towers' and eight Australian +61 numbers. None of them
-- intersected the polygon; all of them reported passed_filter = true.
--
-- ROOT CAUSE -- the geo predicate in BOTH count_available_leads (004:54)
-- and fulfill_order (004:134) reads:
--
--     v_poly IS NULL
--     OR l.geom IS NULL                      <-- short-circuits the filter
--     OR ( bbox AND ST_Covers(...) )
--
-- The middle disjunct was presumably meant as "nothing to test, let it
-- through". In practice it hands every unmapped row to every territory
-- request. There are 565 such rows out of 211,224, and because fulfilment
-- sorts by rating DESC they sit at the TOP of the candidate list -- so the
-- bypass does not merely leak a few extras, it replaces the entire result
-- set. A customer buying Lahore is delivered Brisbane.
--
-- count_available_leads is corrupted by the same clause, so the pre-purchase
-- availability figure was inflated by up to 565 rows that could never be
-- legitimately delivered to that territory.
--
-- THE FIX, in both functions -- when a polygon is supplied a row must have a
-- geometry AND fall inside it:
--
--     v_poly IS NULL
--     OR ( l.geom IS NOT NULL AND ( bbox AND ST_Covers(...) ) )
--
-- v_poly IS NULL still admits every row including unmapped ones, which is
-- correct: an order with no territory constraint is not asking a geographic
-- question, so there is nothing to exclude.
--
-- PART 2 -- repair the data rather than merely hiding it. Some of those 565
-- rows carry parseable latitude/longitude but never got a geometry, because
-- trg_leads_sync_geom fires only BEFORE INSERT OR UPDATE OF latitude,
-- longitude and so cannot backfill a row whose coordinates were written
-- without geom. This sets geom directly for exactly those rows, using the
-- same construction the trigger uses, so they become visible on the map and
-- selectable like any other lead. Rows whose coordinates are genuinely
-- missing stay unmapped -- and, after the predicate change, stay out of
-- territory orders where they cannot be placed.
-- ------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- PART 2 first: backfill geometry where the coordinates already exist.
-- Deliberately sets geom only (not latitude/longitude), so
-- trg_leads_sync_geom -- which fires on UPDATE OF latitude, longitude --
-- does not run redundantly over rows we are already computing by hand.
-- ---------------------------------------------------------------------------
UPDATE public.leads l
   SET geom = ST_SetSRID(
                ST_MakePoint(
                  l.longitude::double precision,
                  l.latitude::double precision
                ),
                4326
              )
 WHERE l.geom IS NULL
   AND l.latitude  ~ '^-?[0-9]+(\.[0-9]+)?$'
   AND l.longitude ~ '^-?[0-9]+(\.[0-9]+)?$';

-- ---------------------------------------------------------------------------
-- PART 1a — corrected availability count. Same signature, same grants, so
-- the Edge Function calling it needs no change.
-- ---------------------------------------------------------------------------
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
          -- No territory requested: every row is eligible, mapped or not.
          v_poly IS NULL
          OR (
            -- Territory requested: the row must be mapped AND inside it.
            -- A NULL geometry cannot be shown to be inside anything, so it
            -- is excluded rather than let through (042: this disjunct
            -- delivered Brisbane to a Lahore order).
            l.geom IS NOT NULL
            AND (
              -- A rectangular fence's bbox test IS the exact test, so skip
              -- the expensive geography round-trip (matters at 211k+ rows).
              (ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
              OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography))
            )
          )
        );

  RETURN COALESCE(v_count, 0);
END;
$$;

-- ---------------------------------------------------------------------------
-- PART 1b — corrected fulfilment. Only the geo predicate changes; ordering,
-- contact attachment, billing and the status transition are untouched.
-- ---------------------------------------------------------------------------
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
            -- No territory: everything qualifies.
            v_poly IS NULL
            OR (
              -- Territory: must be mapped AND inside it. The previous
              -- `OR l.geom IS NULL` let 565 unmapped rows through and, with
              -- the rating sort below, they displaced every genuine match.
              l.geom IS NOT NULL
              AND (
                (ST_Equals(v_poly, ST_Envelope(v_poly)) AND l.geom && v_poly)
                OR (l.geom && v_poly AND ST_Covers(v_poly::geography, l.geom::geography))
              )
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

-- ---------------------------------------------------------------------------
-- GRANTS — unchanged from 004. service_role ONLY.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.count_available_leads(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fulfill_order(bigint)               FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.count_available_leads(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fulfill_order(bigint)               TO service_role;

NOTIFY pgrst, 'reload schema';

-- LAAS 045 — REMOVE QA INGEST TEST ROWS FROM PRODUCTION
--
-- While verifying the alert pipeline end-to-end (043 null-geom fix, then the
-- automatic ingest -> trigger -> Resend chain) two synthetic leads were
-- written through `ingest-leads`:
--
--   "QA INGEST TEST — delete me"        (from the 032-era ingest probe)
--   "QA ALERT CHAIN TEST — delete me"   (proving the auto-send chain)
--
-- Both sit inside the Lahore fence, so they fired real lead_alerts, and
-- because `leads` is world-readable (masked) they would have been visible to
-- every visitor on the map. The alerts are the QA account's own rows and are
-- removed with them so the dashboard does not advertise deleted leads.
--
-- `leads` grants no DELETE to authenticated (001), by design — this runs as
-- the migration role, which owns the table, so no grant is needed or added.
-- Matching on the explicit "delete me" marker only: no real record is named
-- that way, and nothing else is touched.
-- ------------------------------------------------------------------------------

WITH doomed AS (
  DELETE FROM public.leads
  WHERE name ILIKE '%delete me%'
  RETURNING id
)
DELETE FROM public.lead_alerts
WHERE lead_id IN (SELECT id FROM doomed)
   OR lead_snapshot->>'name' ILIKE '%delete me%';

-- Order 1 was a pre-fulfillment probe left in `pending_payment` with zero
-- delivered leads (see 031: the legacy orders_guard reverted every payment).
-- It has never been and will never be fulfilled; keeping it would show a
-- permanently stuck order in the vault UI.
DELETE FROM public.orders WHERE id = 1 AND status = 'pending_payment'
  AND NOT EXISTS (SELECT 1 FROM public.order_leads ol WHERE ol.order_id = 1);

NOTIFY pgrst, 'reload schema';

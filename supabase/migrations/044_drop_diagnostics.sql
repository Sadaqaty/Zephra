-- LAAS 044 — REMOVE EVERY DIAGNOSTIC FUNCTION
--
-- Migrations 008-042 added probe functions to answer questions that could
-- not be asked over REST (no psql access to this project, and `db dump
-- --remote` fails on the CLI login role). Each was deliberately narrow --
-- REVOKE'd from anon, GRANT'd only to authenticated, and most refusing to
-- run unless the caller owned the row being inspected.
--
-- All the questions are now answered:
--
--   013-021  viewport counts were timing out; fixed with format(%L)
--            literals and EXPLAIN row estimates (live in count_leads_in_bounds)
--   022/031  laas_diag, laas_diag_bounds dropped; the legacy trg_orders_guard
--            trigger that silently reverted every payment was identified and
--            dropped
--   032-036  contacts has 19,918 rows, 4,530 carrying a real email or phone;
--            93-98% of leads carry a real phone by region
--   037-041  fulfil_order's ORDER BY rating was NOT the fault (top-19 by
--            rating is 19/19 phone-ok, better than an unsorted draw)
--   042      the real fault: `OR l.geom IS NULL` let 565 unmapped rows
--            bypass the territory filter and, sorted first by rating,
--            displaced every genuine match -- order #2 delivered Brisbane
--            to a Lahore order
--
-- 043 closed that hole in count_available_leads and fulfill_order. Nothing
-- depends on these probes any more, and a production database should not
-- carry functions whose only purpose was to debug it.
--
-- Dropped defensively with IF EXISTS so this stays valid whatever of the
-- earlier chain actually landed.
-- ------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.laas_diag_counts();
DROP FUNCTION IF EXISTS public.laas_diag_contacts_quality();
DROP FUNCTION IF EXISTS public.laas_diag_lead_quality();
DROP FUNCTION IF EXISTS public.laas_diag_region_quality();
DROP FUNCTION IF EXISTS public.laas_diag_plan();
DROP FUNCTION IF EXISTS public.laas_diag_selection_quality();
DROP FUNCTION IF EXISTS public.laas_diag_order_geometry(bigint);
DROP FUNCTION IF EXISTS public.laas_diag_dump(text);
DROP FUNCTION IF EXISTS public.laas_fulfill_diag(bigint);
DROP FUNCTION IF EXISTS public.laas_diag();
DROP FUNCTION IF EXISTS public.laas_diag_bounds();

NOTIFY pgrst, 'reload schema';

-- LAAS 022 — REMOVE THE DIAGNOSTIC PROBE
--
-- laas_diag_bounds() (015/016) was used to read back the EXPLAIN plans while
-- the count estimate was being fixed. The fix is verified, so the probe goes:
-- it runs a full unfiltered count(*) of public.leads, which is exactly the
-- multi-second query we spent 013-021 making sure nobody can trigger.
-- ------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.laas_diag_bounds(double precision, double precision, double precision, double precision, text);

NOTIFY pgrst, 'reload schema';

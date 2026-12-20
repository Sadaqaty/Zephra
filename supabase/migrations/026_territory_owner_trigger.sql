-- LAAS 026 — STAMP TERRITORY OWNERSHIP IN THE DATABASE, NOT THE BROWSER
--
-- Saving a fence failed with 42501 "new row violates row-level security
-- policy for table territories" and the UI reported "You are not signed in"
-- even though the session was perfectly valid.
--
-- Cause: territory_all_own has
--     WITH CHECK (user_id = auth.uid() AND user_id IS NOT NULL)
-- but the client insert (src/lib/api.ts saveTerritory) never sends user_id,
-- so the column arrives NULL and the check rejects it.
--
-- Fix: a BEFORE INSERT trigger fills user_id from auth.uid(). The database
-- is the only party that may decide ownership, which is the whole point of
-- the policy -- letting the browser supply the column would make it a
-- suggestion. WITH CHECK is evaluated AFTER BEFORE-triggers, so the row now
-- satisfies it. A matching BEFORE UPDATE trigger stops a later
-- `update user_id` from re-homing a fence to someone else.
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.territories_set_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.user_id := auth.uid();
    IF NEW.user_id IS NULL THEN
      RAISE EXCEPTION 'Not authenticated';
    END IF;
  ELSE
    -- Ownership is immutable: ignore any attempt to rewrite it.
    NEW.user_id := OLD.user_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_territories_set_owner ON public.territories;
CREATE TRIGGER trg_territories_set_owner
  BEFORE INSERT OR UPDATE ON public.territories
  FOR EACH ROW
  EXECUTE FUNCTION public.territories_set_owner();

-- The trigger is SECURITY DEFINER so it can read auth.uid() regardless of the
-- caller's search_path, but it must never be callable directly.
REVOKE ALL ON FUNCTION public.territories_set_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.territories_set_owner() TO authenticated;

NOTIFY pgrst, 'reload schema';

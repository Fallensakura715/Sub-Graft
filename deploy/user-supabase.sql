CREATE TABLE IF NOT EXISTS public.subgraft_objects (
  object_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL
);

ALTER TABLE public.subgraft_objects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subgraft_objects FROM PUBLIC;
-- Supabase also exposes these roles through its Data API.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.subgraft_objects FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.subgraft_objects FROM authenticated;
  END IF;
END $$;
-- Use a dedicated LOGIN role for SubGraft. Grant USAGE on schema public and
-- SELECT, INSERT, UPDATE, DELETE on public.subgraft_objects to that role.
-- Add an RLS policy for the dedicated role, scoped to this table.

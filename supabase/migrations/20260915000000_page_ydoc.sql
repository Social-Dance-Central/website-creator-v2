-- Durable, authoritative Y.Doc state for the realtime-collab editor (C3a).
--
-- One row per page holding the FULL encoded Y.Doc state (Y.encodeStateAsUpdate),
-- written/read ONLY by the collab service's service-role client. Clients never
-- touch this table directly — they go through the collab (Hocuspocus) service —
-- so RLS is enabled with NO policies and NO grants to anon/authenticated. The
-- service role bypasses RLS entirely; every other role is denied by default.
--
-- The normalized tables (pages_v2/sections/…) remain the source the doc is first
-- hydrated FROM; the C4 projection back into them is a separate later step.
BEGIN;

CREATE TABLE public.page_ydoc (
  page_id uuid PRIMARY KEY REFERENCES public.pages_v2(id) ON DELETE CASCADE,
  ydoc bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Maintain updated_at on every write (shared trigger fn from the greenfield schema).
CREATE TRIGGER set_updated_at_page_ydoc
  BEFORE UPDATE ON public.page_ydoc
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Lock the table down: RLS on, and revoke the default table privileges from the
-- client roles so only the service role (which bypasses RLS) can read/write it.
ALTER TABLE public.page_ydoc ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.page_ydoc FROM anon, authenticated;

COMMIT;

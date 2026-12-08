-- Search setup proposals (editor: Analytics tab → Search & AI visibility → Search setup;
-- Claude connector tools get_search_setup / submit_search_setup).
--
-- A website's site name (seo_title), focus keyword and other search phrases (seo_keywords)
-- decide which searches the paid visibility check runs. Before running it, the owner can ask
-- their Claude to review those three fields for free: the connector hands Claude the site's
-- facts, Claude stores a proposal here, and the editor shows each proposed field next to the
-- current one with an Apply button. Nothing on the website changes until a person applies it
-- (an ordinary edit that still needs Save and Publish), so the live editor's collaboration
-- document stays the only writer of page fields. One row per page: a new proposal replaces the
-- previous one.
--
-- Read: whoever can edit the page (current_user_can_edit_page). Write: the same people, and a
-- proposal always names the person whose Claude stored it (proposed_by = the caller, enforced
-- by the policies whatever path writes the row). The proposal is data every editor of the page
-- may read; it is never sent to an assistant as instructions. proposed_at comes from the
-- database clock.
BEGIN;

CREATE TABLE public.page_search_setup_proposals (
  page_id uuid PRIMARY KEY REFERENCES public.pages_v2(id) ON DELETE CASCADE,
  proposal jsonb NOT NULL CHECK (jsonb_typeof(proposal) = 'object' AND octet_length(proposal::text) <= 16384),
  proposed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  proposed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.page_search_setup_proposals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Page editors read search setup proposals" ON public.page_search_setup_proposals
  FOR SELECT TO authenticated
  USING (public.current_user_can_edit_page(page_id));

CREATE POLICY "Page editors store search setup proposals" ON public.page_search_setup_proposals
  FOR INSERT TO authenticated
  WITH CHECK (proposed_by = auth.uid() AND public.current_user_can_edit_page(page_id));

CREATE POLICY "Page editors replace search setup proposals" ON public.page_search_setup_proposals
  FOR UPDATE TO authenticated
  USING (public.current_user_can_edit_page(page_id))
  WITH CHECK (proposed_by = auth.uid() AND public.current_user_can_edit_page(page_id));

CREATE POLICY "Page editors remove search setup proposals" ON public.page_search_setup_proposals
  FOR DELETE TO authenticated
  USING (public.current_user_can_edit_page(page_id));

REVOKE ALL ON public.page_search_setup_proposals FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.page_search_setup_proposals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.page_search_setup_proposals TO service_role;

-- The connector stores a proposal (again). SECURITY INVOKER: the policies above decide who may,
-- so a page the caller cannot edit fails with the row-level security error (42501).
CREATE OR REPLACE FUNCTION public.propose_page_search_setup(p_page_id uuid, p_proposal jsonb)
RETURNS timestamptz
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.page_search_setup_proposals AS p (page_id, proposal, proposed_by, proposed_at)
  VALUES (p_page_id, p_proposal, auth.uid(), clock_timestamp())
  ON CONFLICT (page_id) DO UPDATE
    SET proposal = excluded.proposal,
        proposed_by = auth.uid(),
        proposed_at = clock_timestamp()
  RETURNING p.proposed_at;
$$;

REVOKE ALL ON FUNCTION public.propose_page_search_setup(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.propose_page_search_setup(uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.propose_page_search_setup(uuid, jsonb) TO authenticated, service_role;

COMMIT;

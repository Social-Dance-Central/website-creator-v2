/**
 * @file AuthorScriptsContext.tsx
 * @description Decides whether page-author JavaScript (Script and Shortcode
 * blocks) may run in the current render tree.
 *
 * SECURITY (re-audit 2026-11-02, R3-H1). Author scripts are an accepted design
 * ONLY on the exported site, which lives on its own origin. Everywhere else the
 * page is rendered on the EDITOR origin: the live preview is a same-origin
 * `<iframe srcdoc>` that React portals into, and the editor app also hosts
 * `/p/:slug`, `/:slug` and `/blog`. A script running there can read the
 * viewer's Supabase session and stored organizer tokens through `parent` /
 * `localStorage`, so a collaborator's Script block would run as whoever opens
 * the page (an SDC admin, for example).
 *
 * The policy therefore FAILS CLOSED: with no provider, scripts never run and the
 * block renders an inert placeholder. Only the exported site's generated
 * `App.tsx` (`generateAppTsx` in server/worker/templates/scaffold.ts) opts in
 * with `RUN_AUTHOR_SCRIPTS`. The editor preview provides an inert policy with
 * translated labels (LivePreview), because this public module must not import
 * the editor's i18n.
 */

import { createContext, useContext } from "react";

/** Copy for the inert placeholder. English defaults live here; the editor
 *  preview passes its translated strings. */
export interface InertScriptLabels {
  title: string;
  description: string;
  showSandbox: string;
  hideSandbox: string;
  sandboxNote: string;
  sandboxFrameTitle: string;
}

export type AuthorScriptsPolicy =
  | { readonly run: true }
  | { readonly run: false; readonly labels: InertScriptLabels };

/** The exported site's policy: the only place author scripts execute. */
export const RUN_AUTHOR_SCRIPTS: AuthorScriptsPolicy = { run: true };

const INERT_AUTHOR_SCRIPTS: AuthorScriptsPolicy = {
  run: false,
  labels: {
    title: "Custom code is paused here",
    description:
      "For security, scripts in this block never run inside the editor. They run on the published site.",
    showSandbox: "Preview in a sandbox",
    hideSandbox: "Hide sandbox preview",
    sandboxNote:
      "Sandboxed preview: the code runs isolated from the editor, so widgets that need cookies or storage may not load here.",
    sandboxFrameTitle: "Sandboxed script preview",
  },
};

const AuthorScriptsContext = createContext<AuthorScriptsPolicy>(INERT_AUTHOR_SCRIPTS);

export const AuthorScriptsProvider = AuthorScriptsContext.Provider;

/** The policy for this subtree. Inert unless an ancestor provided `RUN_AUTHOR_SCRIPTS`. */
export function useAuthorScriptsPolicy(): AuthorScriptsPolicy {
  return useContext(AuthorScriptsContext);
}

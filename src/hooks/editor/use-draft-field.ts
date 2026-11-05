/**
 * @file use-draft-field.ts
 * @description `useDraftField`: a text input's draft mirrored to a page field. The draft is what is
 * typed (it can be invalid or unnormalised); the page field only receives values the caller commits.
 * A page value that differs from the last one THIS field committed came from elsewhere (another editor,
 * undo, a reload of the page) and replaces the draft; the field's own commits do not, so normalising a
 * value on its way to the page ("social.x" to "https://social.x", a trailing slash dropped) never
 * rewrites what is still being typed. Editor-only.
 */

import { useEffect, useRef, useState } from "react";

export interface DraftField {
  /** The text shown in the input. */
  draft: string;
  /** Replace the draft without touching the page (typing, tidy-up on blur). */
  setDraft: (value: string) => void;
  /** Write `value` to the page and remember it as this field's own write. */
  commit: (value: string) => void;
}

/**
 * @param saved the page's current value for the field ("" when unset).
 * @param write persists a committed value to the page (e.g. `(v) => updatePage({ x: v })`).
 */
export function useDraftField(saved: string, write: (value: string) => void): DraftField {
  const [draft, setDraft] = useState(saved);
  const lastWritten = useRef(saved);
  useEffect(() => {
    if (saved !== lastWritten.current) {
      lastWritten.current = saved;
      setDraft(saved);
    }
  }, [saved]);
  const commit = (value: string) => {
    lastWritten.current = value;
    write(value);
  };
  return { draft, setDraft, commit };
}

/**
 * @file InertAuthorScript.tsx
 * @description What a Script or Shortcode block shows wherever author scripts
 * may not run (the editor preview and the editor-hosted routes; see
 * AuthorScriptsContext). Nothing here executes the author's code in the
 * current document.
 *
 * The optional sandbox preview renders ONLY this block's code in a nested
 * `<iframe sandbox="allow-scripts" srcdoc>`. Without `allow-same-origin` the
 * frame gets an opaque origin, so its scripts cannot reach the editor's
 * window, storage or session. Never add `allow-same-origin` (or popups /
 * top-navigation) to it: scripts plus same-origin can remove their own sandbox.
 */

import { useState, type MouseEvent } from "react";
import type { InertScriptLabels } from "@/components/public/AuthorScriptsContext";

function sandboxDocument(code: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${code}</body></html>`;
}

interface InertAuthorScriptProps {
  /** The block's raw code, used only inside the sandboxed frame. */
  code: string;
  labels: InertScriptLabels;
}

export function InertAuthorScript({ code, labels }: InertAuthorScriptProps) {
  const [sandboxOpen, setSandboxOpen] = useState(false);

  // Keep the toggle from also selecting the section in the editor.
  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setSandboxOpen((open) => !open);
  };

  return (
    <div
      data-inert-author-script
      role="note"
      className="w-full space-y-2 rounded-lg border border-dashed border-current p-4 text-sm"
    >
      <p className="font-semibold">{labels.title}</p>
      <p className="opacity-80">{labels.description}</p>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={sandboxOpen}
        className="font-medium underline underline-offset-2"
      >
        {sandboxOpen ? labels.hideSandbox : labels.showSandbox}
      </button>
      {sandboxOpen && (
        <>
          <iframe
            sandbox="allow-scripts"
            srcDoc={sandboxDocument(code)}
            title={labels.sandboxFrameTitle}
            referrerPolicy="no-referrer"
            className="block h-[360px] w-full rounded border-0 bg-white"
          />
          <p className="text-xs opacity-70">{labels.sandboxNote}</p>
        </>
      )}
    </div>
  );
}

/**
 * @file registry-exhaustiveness.test.tsx
 * @description Fail-fast guard: every section type has a registered EDITOR.
 *
 * `SectionEditorRegistry` (../SectionEditorRegistry.tsx) dispatches on the section
 * type through a `switch`; a type with no matching `case` silently falls through to
 * the `UnknownEditor` fallback at runtime while compiling green. The public
 * RENDERER's equivalent gap is already caught by the SSG prerender-parity test
 * (src/components/public/__tests__/ssg-prerender.test.tsx — "Unknown section type").
 * This is its editor-side twin: it iterates the single source of truth for section
 * types (`ALL_SECTION_TYPES` = `sectionTypeSchema.options`) so a NEWLY-added type is
 * automatically included, and fails here if that type has no editor registered —
 * telling whoever adds the section (AI or human) at CI time instead of shipping a
 * section that can't be edited in the inspector.
 *
 * `EMPTY` and `METADATA` intentionally render `null` (no editable content); that is
 * NOT the unknown fallback, so they correctly pass.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SectionEditorRegistry } from "../SectionEditorRegistry";
import { ALL_SECTION_TYPES } from "@/test/fixtures/all-sections-page";

describe("SectionEditorRegistry: every section type resolves an editor", () => {
  it.each([...ALL_SECTION_TYPES])(
    "has an editor (no Unknown fallback) for section type '%s'",
    (type) => {
      // A registered type renders its lazy editor behind the Suspense fallback; an
      // UNregistered type synchronously renders UnknownEditor's message. We assert
      // synchronously (before the lazy chunk resolves), so only the switch dispatch
      // — the thing that can be forgotten — is under test.
      render(
        <SectionEditorRegistry
          sectionType={type}
          sectionId={`sec-${type}`}
          content={{}}
          onContentChange={() => {}}
        />,
      );
      expect(
        screen.queryByText(/No editor available for section type/i),
      ).toBeNull();
    },
  );

  it("still detects an UNregistered type (keeps the fallback text in sync)", () => {
    // Positive control: a type with no `case` MUST surface the fallback, so this
    // guard can't silently rot if the UnknownEditor copy is reworded.
    render(
      <SectionEditorRegistry
        sectionType="__not_a_real_section_type__"
        sectionId="x"
        content={{}}
        onContentChange={() => {}}
      />,
    );
    expect(
      screen.queryByText(/No editor available for section type/i),
    ).not.toBeNull();
  });
});

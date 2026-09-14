/**
 * Regression: image/testimonials section editors must pass the PAGE id (not the
 * SECTION id) to their ImageUpload.
 *
 * Bug: ImageSectionEditor/TestimonialsEditor passed `pageId={sectionId}`, so
 * `POST /api/v1/upload-url` carried a section id as `pageId`. A section id is not
 * a `pages_v2` row, so `user_can_edit_page(sectionId, uid)` returned false → 404
 * ("We couldn't start the upload") for every non-admin owner (admins bypass the
 * page check via has_role, masking it). This locks the correct wiring.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

const captured = vi.hoisted(() => ({ pageIds: [] as (string | undefined)[] }));

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: (props: { pageId?: string }) => {
    captured.pageIds.push(props.pageId);
    return <div data-testid="image-upload" />;
  },
}));

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: () => <div data-testid="rich-text-editor" />,
}));

import ImageSectionEditor from "../ImageSectionEditor";
import TestimonialsEditor from "../TestimonialsEditor";

beforeEach(() => {
  captured.pageIds.length = 0;
});

describe("upload pageId threading (regression: section id was sent as pageId → 404)", () => {
  it("ImageSectionEditor passes the page id — not the section id — to ImageUpload", () => {
    render(
      <ImageSectionEditor
        sectionId="section-9"
        pageId="page-1"
        content={{}}
        onContentChange={() => {}}
      />,
    );
    expect(captured.pageIds).toContain("page-1");
    expect(captured.pageIds).not.toContain("section-9");
  });

  it("TestimonialsEditor passes the page id — not the section id — to the author-photo ImageUpload", () => {
    render(
      <TestimonialsEditor
        sectionId="section-9"
        pageId="page-1"
        content={{ testimonials: [{ quote: "Great!", authorName: "Alice" }] }}
        onContentChange={() => {}}
      />,
    );
    expect(captured.pageIds).toContain("page-1");
    expect(captured.pageIds).not.toContain("section-9");
  });
});

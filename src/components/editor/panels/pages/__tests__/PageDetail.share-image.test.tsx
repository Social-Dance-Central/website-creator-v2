/**
 * PageDetail — Advanced SEO "Share image": the page's own link-preview image
 * (og:image), stored on the page node as `content.seo_image`.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageDetail } from "../PageDetail";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ onChange, label, value, pageId }: { onChange: (url: string) => void; label?: string; value?: string; pageId?: string }) => (
    <button data-value={value} data-page-id={pageId} onClick={() => { onChange("https://cdn.example/brrave-logo.png"); }}>
      {`Upload: ${label ?? ""}`}
    </button>
  ),
}));

const node = (content: Record<string, unknown>) =>
  ({
    id: "brrave",
    type: "metadata",
    label: "Brrave",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    page_slug: "brrave",
    background_type: "default",
    content,
  }) as unknown as Section;

function renderDetail(n: Section) {
  const page = { id: "p1", owner_id: "o", title: "Site", sections: [n] } as unknown as Page;
  const updateSection = vi.fn();
  const store = {
    getState: () => ({ updateSection, updateSectionContent: vi.fn(), updatePage: vi.fn(), deletePageNode: vi.fn() }),
  } as unknown as EditorStoreApi;
  render(
    <EditorLanguageProvider defaultLanguage="en">
      <PageDetail node={n} page={page} allNodes={[n]} attachedContent={[]} storeApi={store} onBack={vi.fn()} onDuplicate={vi.fn()} />
    </EditorLanguageProvider>,
  );
  return { updateSection };
}

describe("PageDetail — Advanced SEO share image", () => {
  it("shows the page's image and writes a new one to content.seo_image, uploading into this page", async () => {
    const user = userEvent.setup();
    const { updateSection } = renderDetail(node({ advanced_seo: true, seo_image: "https://cdn.example/old.png", noindex: false }));
    // Panel groups start collapsed: open "Advanced SEO".
    await user.click(screen.getByText("Advanced SEO"));
    const upload = await screen.findByRole("button", { name: "Upload: Share image" });
    expect(upload).toHaveAttribute("data-value", "https://cdn.example/old.png");
    expect(upload).toHaveAttribute("data-page-id", "p1");
    await user.click(upload);
    expect(updateSection).toHaveBeenCalledWith("brrave", {
      content: { advanced_seo: true, seo_image: "https://cdn.example/brrave-logo.png", noindex: false },
    });
  });
});

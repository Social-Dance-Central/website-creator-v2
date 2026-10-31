/**
 * PageDetail — "Page title" group (show title + subtitle on the page node, site-wide glow).
 */
import { describe, it, expect, vi } from "vitest";
import { useEffect } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageDetail } from "../PageDetail";
import { EditorLanguageProvider, useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

const node = (content: Record<string, unknown> = {}) =>
  ({
    id: "anchor",
    type: "metadata",
    label: "Factions",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    page_slug: "factions",
    background_type: "default",
    content,
  }) as unknown as Section;

function renderDetail(
  n: Section,
  appMode: boolean,
  updateSection = vi.fn(),
  updatePage = vi.fn(),
  extra: { language?: string; translations?: Page["translations"] } = {},
) {
  const page = { id: "p", owner_id: "o", title: "BB26", app_mode: appMode, sections: [n], translations: extra.translations } as unknown as Page;
  const updateSectionContent = vi.fn();
  const store = {
    getState: () => ({ updateSection, updateSectionContent, updatePage, deletePageNode: vi.fn() }),
  } as unknown as EditorStoreApi;
  render(
    <EditorLanguageProvider defaultLanguage="en">
      {extra.language ? <SwitchTo lang={extra.language} /> : null}
      <PageDetail node={n} page={page} allNodes={[n]} attachedContent={[]} storeApi={store} onBack={vi.fn()} onDuplicate={vi.fn()} />
    </EditorLanguageProvider>,
  );
  return { updateSection, updatePage, updateSectionContent, page };
}

/** Moves the editor to another language on mount (the provider owns the state). */
function SwitchTo({ lang }: { lang: string }) {
  const { setLanguage } = useEditorLanguage();
  useEffect(() => { setLanguage(lang); }, [lang, setLanguage]);
  return null;
}

describe("PageDetail — page title", () => {
  it("is offered to regular websites, off by default", async () => {
    const user = userEvent.setup();
    const { updateSection } = renderDetail(node(), false);
    expect(screen.getByText("Hidden")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Show page title" }));
    expect(updateSection).toHaveBeenCalledWith("anchor", { content: { show_page_title: true } });
  });

  it("writes the site-wide title glow", async () => {
    const user = userEvent.setup();
    const { updatePage } = renderDetail(node(), false);
    await user.click(screen.getByText("Page title"));
    await user.click(screen.getByRole("switch", { name: "Title glow" }));
    expect(updatePage).toHaveBeenCalledWith({ app_title_glow: true });
  });

  it("toggles the visible title and edits the subtitle in app mode", async () => {
    const user = userEvent.setup();
    const { updateSection, updateSectionContent } = renderDetail(node({ page_subtitle: "Hi" }), true);
    expect(screen.getByText("Title + subtitle")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Show page title" }));
    expect(updateSection).toHaveBeenCalledWith("anchor", { content: { page_subtitle: "Hi", show_page_title: false } });
    await user.click(screen.getByText("Page title"));
    await user.type(screen.getByLabelText("Subtitle (optional)"), "!");
    // Default language: written to the page node's content, as before.
    expect(updateSectionContent).toHaveBeenLastCalledWith("anchor", { page_subtitle: "Hi!" });
  });

  it("stores the subtitle as a translation in a second language and leaves the default untouched", async () => {
    const user = userEvent.setup();
    const { updateSectionContent, updatePage } = renderDetail(
      node({ page_subtitle: "Everything you need" }),
      true,
      vi.fn(),
      vi.fn(),
      { language: "es", translations: { es: { sections: { anchor: { content: { page_subtitle: "Todo lo que" } } } } } as Page["translations"] },
    );
    await user.click(screen.getByText("Page title"));
    const field = screen.getByLabelText("Subtitle (optional)");
    // Shows the Spanish value, not the default-language one.
    expect(field).toHaveValue("Todo lo que");
    await user.type(field, "!");
    expect(updateSectionContent).not.toHaveBeenCalled();
    const apply = updatePage.mock.calls.at(-1)?.[0] as (live: Page) => Partial<Page>;
    const live = { id: "p", sections: [node({ page_subtitle: "Everything you need" })], translations: { es: { sections: { anchor: { content: { page_subtitle: "Todo lo que" } } } } } } as unknown as Page;
    const patch = apply(live);
    type Translations = Record<string, { sections?: Record<string, { content?: Record<string, string> }> }>;
    expect((patch.translations as Translations).es?.sections?.anchor?.content?.page_subtitle).toBe("Todo lo que!");
    // The default-language content is not part of the patch.
    expect(patch).not.toHaveProperty("sections");
    expect(live.sections?.[0]?.content.page_subtitle).toBe("Everything you need");
  });

  it("falls back to the default subtitle in a language without a translation", async () => {
    const user = userEvent.setup();
    renderDetail(node({ page_subtitle: "Everything you need" }), true, vi.fn(), vi.fn(), { language: "es" });
    await user.click(screen.getByText("Page title"));
    expect(screen.getByLabelText("Subtitle (optional)")).toHaveValue("Everything you need");
  });
});

/**
 * R3-H1 end to end through the editor preview: the real LivePreview →
 * PublicLanding → SectionRenderer → ScriptSection / ShortcodeSection chain must
 * never create a <script> in the editor realm, and shows the translated
 * placeholder instead. (PreviewIframe renders its children inline under jsdom,
 * which is exactly the editor realm the real same-origin iframe shares.)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { LivePreview } from "../LivePreview";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import { useUIStore } from "@/store/ui-store";
import { activateEditorLocale } from "@/i18n/i18n";
import type { Page, Section } from "@/types";

vi.mock("@/lib/supabase/queries", () => ({ fetchBlogPosts: vi.fn().mockResolvedValue([]) }));

const SCRIPT = '<script>window.__r3h1Preview = "ran"</script><p class="embed-text">Widget</p>';

function section(id: string, type: string, content: Record<string, unknown>, sort: number): Section {
  return {
    id,
    type,
    label: type,
    show: true,
    sort_order: sort,
    layout: "card",
    content,
    navigation_mode: "menu",
  } as unknown as Section;
}

const page = {
  id: "page-r3h1",
  owner_id: "collaborator",
  title: "Hostile page",
  enabled_languages: ["en"],
  sections: [
    section("s-script", "script", { scriptContent: SCRIPT }, 0),
    section("s-shortcode", "shortcode", { shortcodeContent: SCRIPT }, 1),
  ],
} as unknown as Page;

beforeEach(() => {
  // Browser APIs the public sections use that bare jsdom lacks.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() { return []; }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as { __r3h1Preview?: string }).__r3h1Preview;
});

describe("LivePreview — author scripts never run in the editor (R3-H1)", () => {
  it("renders Script and Shortcode blocks as inert placeholders with no script element", async () => {
    useUIStore.setState({ previewSlug: null });
    // Every <script> node ever inserted (a browser runs it on insertion, even if
    // it is removed again before we look).
    const scriptTags: string[] = [];
    const collect = (records: MutationRecord[]) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof Element && (node.nodeName === "SCRIPT" || node.querySelector("script"))) {
            scriptTags.push(node.outerHTML);
          }
        });
      }
    };
    const observer = new MutationObserver(collect);
    observer.observe(document, { childList: true, subtree: true });

    render(
      <EditorLanguageProvider>
        <LivePreview page={page} />
      </EditorLanguageProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("note")).toHaveLength(2);
    });
    for (const note of screen.getAllByRole("note")) {
      expect(note).toHaveTextContent("Custom code is paused here");
      expect(note).toHaveTextContent("They run on the published site.");
    }
    expect(screen.getAllByText("Widget")).toHaveLength(2);
    // Flush pending records synchronously; the callback would only run later.
    collect(observer.takeRecords());
    observer.disconnect();
    expect(scriptTags).toEqual([]);
    expect(document.querySelectorAll("script")).toHaveLength(0);
    expect((window as { __r3h1Preview?: string }).__r3h1Preview).toBeUndefined();
  });

  it("labels the placeholder in the editor's UI language", async () => {
    useUIStore.setState({ previewSlug: null });
    await activateEditorLocale("es");
    try {
      render(
        <EditorLanguageProvider>
          <LivePreview page={page} />
        </EditorLanguageProvider>,
      );
      await waitFor(() => {
        expect(screen.getAllByRole("note")).toHaveLength(2);
      });
      expect(screen.getAllByRole("note")[0]).toHaveTextContent("El código personalizado está en pausa aquí");
      expect(screen.getAllByRole("button", { name: "Ver en un entorno aislado" })).toHaveLength(2);
    } finally {
      await activateEditorLocale("en");
    }
  });
});

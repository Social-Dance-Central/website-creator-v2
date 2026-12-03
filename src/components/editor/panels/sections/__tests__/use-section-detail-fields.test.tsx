/**
 * useSectionDetailFields — guards against a section whose `content` is missing.
 * Regression for Sentry 157198889: `Object.keys(undefined)` in handleTypeSelect.
 */
import { describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { EditorLanguageProvider, useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store/editor-store";
import type { Page, Section } from "@/types";
import { useSectionDetailFields } from "../use-section-detail-fields";

function makeSection(overrides: Partial<Section> = {}): Section {
  return {
    id: "sec-1",
    type: "about",
    label: "About Us",
    show: true,
    sort_order: 0,
    layout: "card",
    content: { text: "Hello" },
    ...overrides,
  } as Section;
}
function makePage(sections: Section[]): Page {
  return { id: "page-1", owner_id: "owner-1", title: "Test Page", sections } as Page;
}
function setup(section: Section) {
  const page = makePage([section]);
  const store = createEditorStore();
  store.getState().setPage(page);
  const setPendingType = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <EditorLanguageProvider>{children}</EditorLanguageProvider>
  );
  const { result } = renderHook(
    () => useSectionDetailFields(section, page, store, setPendingType),
    { wrapper },
  );
  return { result, store, setPendingType };
}

describe("useSectionDetailFields — handleTypeSelect", () => {
  it("asks for confirmation when the section has content", () => {
    const { result, store, setPendingType } = setup(makeSection());
    result.current.handleTypeSelect("info");
    expect(setPendingType).toHaveBeenCalledWith("info");
    expect(store.getState().page?.sections?.[0]?.type).toBe("about");
  });

  it("changes the type directly when content is empty", () => {
    const { result, store, setPendingType } = setup(makeSection({ content: {} } as Partial<Section>));
    result.current.handleTypeSelect("info");
    expect(setPendingType).not.toHaveBeenCalled();
    expect(store.getState().page?.sections?.[0]?.type).toBe("info");
  });

  it("does not crash when the section has no content at all", () => {
    const section = makeSection();
    delete (section as { content?: unknown }).content;
    const { result, store, setPendingType } = setup(section);
    expect(result.current.content).toEqual({});
    expect(() => { result.current.handleTypeSelect("info"); }).not.toThrow();
    expect(setPendingType).not.toHaveBeenCalled();
    expect(store.getState().page?.sections?.[0]?.type).toBe("info");
  });

  it("does not crash when content is null", () => {
    const section = makeSection({ content: null as unknown as Section["content"] });
    const { result } = setup(section);
    expect(result.current.content).toEqual({});
    expect(() => { result.current.handleTypeSelect("info"); }).not.toThrow();
  });
});

describe("useSectionDetailFields — another language", () => {
  it("shows a field written only in that language (empty in the default)", () => {
    const section = makeSection({ type: "ticket_store", content: { ticket_event_name: "Fest" } } as Partial<Section>);
    const page = {
      ...makePage([section]),
      translations: { es: { sections: { "sec-1": { content: { ticket_email_body: "Hola {{name}}" } } } } },
    } as unknown as Page;
    const store = createEditorStore();
    store.getState().setPage(page);
    const wrapper = ({ children }: { children: ReactNode }) => <EditorLanguageProvider>{children}</EditorLanguageProvider>;
    const { result } = renderHook(
      () => ({ fields: useSectionDetailFields(section, page, store, vi.fn()), language: useEditorLanguage() }),
      { wrapper },
    );
    act(() => { result.current.language.setLanguage("es"); });
    expect(result.current.fields.content).toMatchObject({ ticket_event_name: "Fest", ticket_email_body: "Hola {{name}}" });
  });
});

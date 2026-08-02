import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import React from "react";
import { EditorLanguageProvider, useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Title",
    tagline: "Tagline",
    ...overrides,
  } as Page;
}

function wrapper({ children }: { children: React.ReactNode }) {
  return <EditorLanguageProvider defaultLanguage="en">{children}</EditorLanguageProvider>;
}

function wrapperEs({ children }: { children: React.ReactNode }) {
  return <EditorLanguageProvider defaultLanguage="en">{children}</EditorLanguageProvider>;
}

describe("useEditorLanguage — throws outside provider", () => {
  it("throws when used outside EditorLanguageProvider", () => {
    expect(() =>
      renderHook(() => useEditorLanguage()),
    ).toThrow("useEditorLanguage must be used within an EditorLanguageProvider");
  });
});

describe("EditorLanguageProvider — initial state", () => {
  it("starts with defaultLanguage as currentLanguage", () => {
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    expect(result.current.currentLanguage).toBe("en");
  });

  it("starts with isDefaultLanguage=true", () => {
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    expect(result.current.isDefaultLanguage).toBe(true);
  });
});

describe("EditorLanguageProvider — setLanguage", () => {
  it("changes currentLanguage when setLanguage is called", () => {
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    expect(result.current.currentLanguage).toBe("es");
  });

  it("sets isDefaultLanguage=false when switched to non-default language", () => {
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    expect(result.current.isDefaultLanguage).toBe(false);
  });

  it("sets isDefaultLanguage=true when switched back to default language", () => {
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    act(() => { result.current.setLanguage("en"); });
    expect(result.current.isDefaultLanguage).toBe(true);
  });
});

describe("EditorLanguageProvider — getTranslatedValue", () => {
  it("returns the page field directly on the default language", () => {
    const page = makePage({ title: "Hello" });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    expect(result.current.getTranslatedValue(page, "title")).toBe("Hello");
  });

  it("returns the translated value when language is switched", () => {
    const page = makePage({
      title: "Hello",
      translations: { es: { title: "Hola" } as unknown as Record<string, unknown> },
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    expect(result.current.getTranslatedValue(page, "title")).toBe("Hola");
  });

  it("falls back to default page field when translation is missing for the field", () => {
    const page = makePage({
      title: "Hello",
      translations: { es: {} as unknown as Record<string, unknown> },
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    expect(result.current.getTranslatedValue(page, "title")).toBe("Hello");
  });
});

describe("EditorLanguageProvider — getTranslatedSectionContent", () => {
  it("returns section content on default language", () => {
    const page = makePage({
      sections: [{ id: "sec-1", content: { text: "Hello section" } } as unknown as NonNullable<Page["sections"]>[number]],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    expect(result.current.getTranslatedSectionContent(page, "sec-1", "text")).toBe("Hello section");
  });

  it("returns translated section content when available", () => {
    const page = makePage({
      sections: [{ id: "sec-1", content: { text: "Original" } } as unknown as NonNullable<Page["sections"]>[number]],
      translations: {
        es: {
          sections: { "sec-1": { content: { text: "Traducido" } } },
        } as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    expect(result.current.getTranslatedSectionContent(page, "sec-1", "text")).toBe("Traducido");
  });

  it("returns undefined when section is not found", () => {
    const page = makePage({ sections: [] });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    expect(result.current.getTranslatedSectionContent(page, "missing", "text")).toBeUndefined();
  });
});

describe("EditorLanguageProvider — updateTranslation", () => {
  it("updates the page field directly on the default language", () => {
    const page = makePage({ title: "Old" });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    const updated = result.current.updateTranslation(page, "title", "New");
    expect(updated.title).toBe("New");
    expect(updated.translations).toBeUndefined();
  });

  it("writes to the translations object on a non-default language", () => {
    const page = makePage({ title: "Hello" });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    const updated = result.current.updateTranslation(page, "title", "Hola");
    expect((updated.translations?.["es"] as Record<string, unknown>)?.title).toBe("Hola");
    // Original page title is unchanged
    expect(updated.title).toBe("Hello");
  });

  it("merges with existing translations for that language", () => {
    const page = makePage({
      title: "Hello",
      translations: { es: { tagline: "Eslogan" } as unknown as Record<string, unknown> },
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    const updated = result.current.updateTranslation(page, "title", "Hola");
    const esTranslation = updated.translations?.["es"] as Record<string, unknown>;
    expect(esTranslation?.title).toBe("Hola");
    expect(esTranslation?.tagline).toBe("Eslogan");
  });
});

describe("EditorLanguageProvider — updateSectionTranslation", () => {
  it("updates section content directly on the default language", () => {
    const page = makePage({
      sections: [{ id: "sec-1", content: { text: "Old" } } as unknown as NonNullable<Page["sections"]>[number]],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    const updated = result.current.updateSectionTranslation(page, "sec-1", "text", "New");
    expect((updated.sections![0]?.content as Record<string, unknown>)?.text).toBe("New");
  });

  it("writes to translations.sections on a non-default language", () => {
    const page = makePage({
      sections: [{ id: "sec-1", content: { text: "Original" } } as unknown as NonNullable<Page["sections"]>[number]],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    const updated = result.current.updateSectionTranslation(page, "sec-1", "text", "Traducido");
    const esTranslation = updated.translations?.["es"] as Record<string, unknown>;
    const sections = esTranslation?.sections as Record<string, Record<string, unknown>>;
    expect(sections?.["sec-1"]?.content).toMatchObject({ text: "Traducido" });
  });
});

describe("EditorLanguageProvider — getTranslatedSectionField (title/subtitle)", () => {
  it("returns the section root label/description on the default language", () => {
    const page = makePage({
      sections: [{ id: "sec-1", label: "About", description: "Sub" } as unknown as NonNullable<Page["sections"]>[number]],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    expect(result.current.getTranslatedSectionField(page, "sec-1", "label")).toBe("About");
    expect(result.current.getTranslatedSectionField(page, "sec-1", "description")).toBe("Sub");
  });

  it("returns the translated label/description when set for the language", () => {
    const page = makePage({
      sections: [{ id: "sec-1", label: "About", description: "Sub" } as unknown as NonNullable<Page["sections"]>[number]],
      translations: {
        es: { sections: { "sec-1": { label: "Acerca", description: "Subtítulo" } } } as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    expect(result.current.getTranslatedSectionField(page, "sec-1", "label")).toBe("Acerca");
    expect(result.current.getTranslatedSectionField(page, "sec-1", "description")).toBe("Subtítulo");
  });

  it("falls back to the default when the translation lacks the field", () => {
    const page = makePage({
      sections: [{ id: "sec-1", label: "About", description: "Sub" } as unknown as NonNullable<Page["sections"]>[number]],
      translations: { es: { sections: { "sec-1": { label: "Acerca" } } } as unknown as Record<string, unknown> },
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    // description not translated → default
    expect(result.current.getTranslatedSectionField(page, "sec-1", "description")).toBe("Sub");
  });

  it("returns undefined when the section is missing", () => {
    const page = makePage({ sections: [] });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    expect(result.current.getTranslatedSectionField(page, "missing", "label")).toBeUndefined();
  });
});

describe("EditorLanguageProvider — updateSectionField (title/subtitle)", () => {
  it("updates the section root on the default language", () => {
    const page = makePage({
      sections: [{ id: "sec-1", label: "Old", description: "OldSub" } as unknown as NonNullable<Page["sections"]>[number]],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    const updated = result.current.updateSectionField(page, "sec-1", "description", "NewSub");
    expect(updated.sections![0]?.description).toBe("NewSub");
    expect(updated.translations).toBeUndefined();
  });

  it("writes a top-level per-language override without touching the default", () => {
    const page = makePage({
      sections: [{ id: "sec-1", label: "About", description: "Sub" } as unknown as NonNullable<Page["sections"]>[number]],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    const updated = result.current.updateSectionField(page, "sec-1", "description", "Subtítulo");
    const esTranslation = updated.translations?.["es"] as Record<string, unknown>;
    const sections = esTranslation?.sections as Record<string, Record<string, unknown>>;
    // stored at top level (sibling of content), NOT under content
    expect(sections?.["sec-1"]?.description).toBe("Subtítulo");
    expect(sections?.["sec-1"]?.content).toBeUndefined();
    // default section untouched
    expect(updated.sections![0]?.description).toBe("Sub");
  });
});

describe("EditorLanguageProvider — copyFromDefault", () => {
  it("is a no-op on the default language (returns the same page)", () => {
    const page = makePage({ title: "Hello" });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    const copied = result.current.copyFromDefault(page);
    expect(copied).toBe(page);
  });

  it("copies translatable page fields from default into the current translation", () => {
    const page = makePage({
      title: "Hello",
      tagline: "World",
      sections: [],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    const copied = result.current.copyFromDefault(page);
    const esTrans = copied.translations?.["es"] as Record<string, unknown>;
    expect(esTrans?.title).toBe("Hello");
    expect(esTrans?.tagline).toBe("World");
  });

  it("copies section label/description/content into the translations", () => {
    const page = makePage({
      sections: [
        {
          id: "sec-1",
          label: "Services",
          description: "Our services",
          content: { text: "Content here" },
        } as unknown as NonNullable<Page["sections"]>[number],
      ],
    });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper: wrapperEs });
    act(() => { result.current.setLanguage("es"); });
    const copied = result.current.copyFromDefault(page);
    const esTrans = copied.translations?.["es"] as Record<string, unknown>;
    const sections = esTrans?.sections as Record<string, Record<string, unknown>>;
    expect(sections?.["sec-1"]?.label).toBe("Services");
    expect(sections?.["sec-1"]?.description).toBe("Our services");
    expect(sections?.["sec-1"]?.content).toMatchObject({ text: "Content here" });
  });

  it("does not copy empty string fields", () => {
    const page = makePage({ title: "", tagline: "Real tagline" });
    const { result } = renderHook(() => useEditorLanguage(), { wrapper });
    act(() => { result.current.setLanguage("es"); });
    const copied = result.current.copyFromDefault(page);
    const esTrans = copied.translations?.["es"] as Record<string, unknown>;
    expect(esTrans?.title).toBeUndefined();
    expect(esTrans?.tagline).toBe("Real tagline");
  });
});

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePublicLanguage } from "@/hooks/public/use-public-language";
import type { Page } from "@/types";

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    tagline: "A tagline",
    default_language: "en",
    enabled_languages: ["en"],
    ...overrides,
  } as Page;
}

beforeEach(() => {
  localStorage.clear();
  // Clear any lang param from location
  const url = new URL(window.location.href);
  url.searchParams.delete("lang");
  window.history.replaceState({}, "", url.toString());
});

afterEach(() => {
  localStorage.clear();
  const url = new URL(window.location.href);
  url.searchParams.delete("lang");
  window.history.replaceState({}, "", url.toString());
});

describe("usePublicLanguage — initial language selection", () => {
  it("defaults to defaultLanguage when no other signal exists", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }) }),
    );
    expect(result.current.currentLanguage).toBe("en");
  });

  it("uses forcedLanguage when it is in the enabled list", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({
        page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }),
        forcedLanguage: "es",
      }),
    );
    expect(result.current.currentLanguage).toBe("es");
  });

  it("ignores forcedLanguage when it is not in the enabled list", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({
        page: makePage({ default_language: "en", enabled_languages: ["en"] }),
        forcedLanguage: "de",
      }),
    );
    expect(result.current.currentLanguage).toBe("en");
  });

  it("falls back to an enabled language when default_language is not enabled (regression)", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({
        page: makePage({ default_language: "en", enabled_languages: ["es", "fr"] }),
      }),
    );
    // Must never return "en" (not in enabled_languages) — otherwise the switcher can't
    // highlight or return to the initial language.
    expect(["es", "fr"]).toContain(result.current.currentLanguage);
  });

  it("picks up language from URL ?lang= param", () => {
    window.history.replaceState({}, "", "http://localhost:3000/?lang=es");
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }) }),
    );
    expect(result.current.currentLanguage).toBe("es");
  });

  it("ignores URL lang param if not in enabled list", () => {
    window.history.replaceState({}, "", "http://localhost:3000/?lang=de");
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }) }),
    );
    expect(result.current.currentLanguage).toBe("en");
  });

  it("picks up language from localStorage when it is in the enabled list", () => {
    localStorage.setItem("sdc-language", "es");
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }) }),
    );
    expect(result.current.currentLanguage).toBe("es");
  });

  it("ignores stored language when it is not in the enabled list", () => {
    localStorage.setItem("sdc-language", "de");
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }) }),
    );
    expect(result.current.currentLanguage).toBe("en");
  });
});

describe("usePublicLanguage — enabledLanguages / hasMultipleLanguages", () => {
  it("returns hasMultipleLanguages=false for a single language page", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ enabled_languages: ["en"] }) }),
    );
    expect(result.current.hasMultipleLanguages).toBe(false);
  });

  it("returns hasMultipleLanguages=true for multiple languages", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ enabled_languages: ["en", "es", "fr"] }) }),
    );
    expect(result.current.hasMultipleLanguages).toBe(true);
  });

  it("falls back to ['en'] when page has no enabled_languages", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ enabled_languages: undefined as unknown as string[] }) }),
    );
    expect(result.current.enabledLanguages).toEqual(["en"]);
  });

  it("falls back to the page's OWN default language (not 'en') when enabled_languages is unset", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({
        page: makePage({
          default_language: "es",
          enabled_languages: undefined as unknown as string[],
        }),
      }),
    );
    expect(result.current.enabledLanguages).toEqual(["es"]);
  });
});

describe("usePublicLanguage — default language wins over browser for single-language sites", () => {
  it("resolves currentLanguage to the Spanish default even when the browser is English", () => {
    // jsdom reports an English navigator; a Spanish-only site (enabled_languages unset) must not
    // let browser detection override its default — this is the deployed-site 'cookies in English' bug.
    const { result } = renderHook(() =>
      usePublicLanguage({
        page: makePage({
          default_language: "es",
          enabled_languages: undefined as unknown as string[],
        }),
      }),
    );
    expect(result.current.currentLanguage).toBe("es");
  });
});

describe("usePublicLanguage — setLanguage", () => {
  it("switches currentLanguage to a valid language", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ enabled_languages: ["en", "es"] }) }),
    );
    act(() => { result.current.setLanguage("es"); });
    expect(result.current.currentLanguage).toBe("es");
  });

  it("does not switch to a language not in the enabled list", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ enabled_languages: ["en", "es"] }) }),
    );
    act(() => { result.current.setLanguage("de"); });
    expect(result.current.currentLanguage).toBe("en");
  });

  it("stores the selected language in localStorage", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ enabled_languages: ["en", "es"] }) }),
    );
    act(() => { result.current.setLanguage("es"); });
    expect(localStorage.getItem("sdc-language")).toBe("es");
  });

  it("removes ?lang= URL param when switching back to default language", () => {
    window.history.replaceState({}, "", "http://localhost:3000/?lang=es");
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }) }),
    );
    act(() => { result.current.setLanguage("en"); });
    expect(window.location.search).not.toContain("lang=");
  });

  it("sets ?lang= URL param when switching to a non-default language", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: makePage({ default_language: "en", enabled_languages: ["en", "es"] }) }),
    );
    act(() => { result.current.setLanguage("es"); });
    expect(window.location.search).toContain("lang=es");
  });
});

describe("usePublicLanguage — getTranslatedValue", () => {
  it("returns the page field value when on the default language", () => {
    const page = makePage({ title: "Hello", translations: {} });
    const { result } = renderHook(() =>
      usePublicLanguage({ page }),
    );
    expect(result.current.getTranslatedValue("title")).toBe("Hello");
  });

  it("returns the translated value when on a non-default language", () => {
    const page = makePage({
      title: "Hello",
      enabled_languages: ["en", "es"],
      translations: {
        es: { title: "Hola" } as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() =>
      usePublicLanguage({ page, forcedLanguage: "es" }),
    );
    expect(result.current.getTranslatedValue("title")).toBe("Hola");
  });

  it("falls back to default page field when translation is missing for the field", () => {
    const page = makePage({
      title: "Hello",
      enabled_languages: ["en", "es"],
      translations: {
        es: {} as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() =>
      usePublicLanguage({ page, forcedLanguage: "es" }),
    );
    expect(result.current.getTranslatedValue("title")).toBe("Hello");
  });

  it("returns undefined when page is null", () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: null }),
    );
    expect(result.current.getTranslatedValue("title")).toBeUndefined();
  });
});

describe("usePublicLanguage — getTranslatedSectionContent", () => {
  it("returns section content field on default language", () => {
    const page = makePage({
      sections: [
        { id: "sec-1", content: { text: "Default text" } } as unknown as NonNullable<Page["sections"]>[number],
      ],
    });
    const { result } = renderHook(() => usePublicLanguage({ page }));
    expect(result.current.getTranslatedSectionContent("sec-1", "text")).toBe("Default text");
  });

  it("returns translated section content when available", () => {
    const page = makePage({
      enabled_languages: ["en", "es"],
      sections: [
        { id: "sec-1", content: { text: "Default text" } } as unknown as NonNullable<Page["sections"]>[number],
      ],
      translations: {
        es: {
          sections: { "sec-1": { content: { text: "Texto traducido" } } },
        } as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() =>
      usePublicLanguage({ page, forcedLanguage: "es" }),
    );
    expect(result.current.getTranslatedSectionContent("sec-1", "text")).toBe("Texto traducido");
  });

  it("returns undefined for a section that does not exist", () => {
    const page = makePage({ sections: [] });
    const { result } = renderHook(() => usePublicLanguage({ page }));
    expect(result.current.getTranslatedSectionContent("nonexistent", "text")).toBeUndefined();
  });

  it("returns undefined when page is null", () => {
    const { result } = renderHook(() => usePublicLanguage({ page: null }));
    expect(result.current.getTranslatedSectionContent("sec-1", "text")).toBeUndefined();
  });
});

describe("usePublicLanguage — getTranslatedPage", () => {
  it("returns the page as-is on the default language", () => {
    const page = makePage({ title: "Hello" });
    const { result } = renderHook(() => usePublicLanguage({ page }));
    const translated = result.current.getTranslatedPage();
    expect(translated.title).toBe("Hello");
  });

  it("merges top-level translation fields into the page", () => {
    const page = makePage({
      title: "Hello",
      tagline: "Original tagline",
      enabled_languages: ["en", "es"],
      translations: {
        es: { title: "Hola", tagline: "Eslogan" } as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() =>
      usePublicLanguage({ page, forcedLanguage: "es" }),
    );
    const translated = result.current.getTranslatedPage();
    expect(translated.title).toBe("Hola");
    expect(translated.tagline).toBe("Eslogan");
  });

  it("merges secondary/cta3/cta4 translation fields (regression: previously dropped)", () => {
    const page = makePage({
      enabled_languages: ["en", "es"],
      secondary_cta_label: "Learn more",
      cta3_label: "Tickets",
      cta4_label: "Contact",
      translations: {
        es: {
          secondary_cta_label: "Saber más",
          cta3_label: "Entradas",
          cta4_label: "Contacto",
        } as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() =>
      usePublicLanguage({ page, forcedLanguage: "es" }),
    );
    const translated = result.current.getTranslatedPage();
    expect(translated.secondary_cta_label).toBe("Saber más");
    expect(translated.cta3_label).toBe("Entradas");
    expect(translated.cta4_label).toBe("Contacto");
  });

  it("translates section label when section translation is present", () => {
    const page = makePage({
      enabled_languages: ["en", "es"],
      sections: [
        { id: "sec-1", label: "Services", content: {} } as unknown as NonNullable<Page["sections"]>[number],
      ],
      translations: {
        es: {
          sections: { "sec-1": { label: "Servicios" } },
        } as unknown as Record<string, unknown>,
      },
    });
    const { result } = renderHook(() =>
      usePublicLanguage({ page, forcedLanguage: "es" }),
    );
    const translated = result.current.getTranslatedPage();
    expect(translated.sections?.[0]?.label).toBe("Servicios");
  });
});

describe("usePublicLanguage — popstate handling", () => {
  it("updates language when popstate fires with a valid lang param", () => {
    const page = makePage({ default_language: "en", enabled_languages: ["en", "es"] });
    const { result } = renderHook(() => usePublicLanguage({ page }));

    act(() => {
      window.history.replaceState({}, "", "http://localhost:3000/?lang=es");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(result.current.currentLanguage).toBe("es");
  });

  it("reverts to defaultLanguage when popstate fires with no lang param", () => {
    window.history.replaceState({}, "", "http://localhost:3000/?lang=es");
    const page = makePage({ default_language: "en", enabled_languages: ["en", "es"] });
    const { result } = renderHook(() =>
      usePublicLanguage({ page, forcedLanguage: "es" }),
    );

    act(() => {
      window.history.replaceState({}, "", "http://localhost:3000/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(result.current.currentLanguage).toBe("en");
  });
});

import { describe, it, expect } from "vitest";
import { collectSiteFacts } from "../site-facts";
import { countWords, hostOf, visibleText } from "../text-utils";
import { DESCRIPTION, DOMAIN, NAME, SITE, makeSitePage } from "./fixtures";

describe("visibleText", () => {
  it("keeps the words of separate blocks apart", () => {
    expect(visibleText("<p>Somos una escuela.</p><p>Abrimos en 2015.</p>")).toBe("Somos una escuela. Abrimos en 2015.");
    expect(visibleText("<ul><li>Salsa</li><li>Bachata</li></ul>")).toBe("Salsa Bachata");
  });

  it("drops scripts, styles and tags, and decodes entities", () => {
    expect(visibleText("<style>p{color:red}</style><p>Hola &amp; adiós</p><script>alert(1)</script>")).toBe("Hola & adiós");
  });

  it("is empty for anything that is not text", () => {
    expect(visibleText(undefined)).toBe("");
    expect(visibleText(40)).toBe("");
  });
});

describe("countWords", () => {
  it("counts whitespace-separated words and nothing for blank text", () => {
    expect(countWords("  dos   palabras ")).toBe(2);
    expect(countWords("   ")).toBe(0);
  });
});

describe("hostOf", () => {
  it("lower-cases and drops a leading www", () => {
    expect(hostOf("https://WWW.Example.com/a?b=1")).toBe("example.com");
    expect(hostOf("https://shop.example.com/")).toBe("shop.example.com");
  });

  it("is empty for something that is not a URL", () => {
    expect(hostOf("not a url")).toBe("");
  });
});

describe("collectSiteFacts", () => {
  const facts = collectSiteFacts(makeSitePage());

  it("reads the site's address, name, place and keywords", () => {
    expect(facts.baseUrl).toBe(SITE);
    expect(facts.domain).toBe(DOMAIN);
    expect(facts.name).toBe(NAME);
    expect(facts.locality).toBe("Valencia");
    expect(facts.language).toBe("es");
    expect(facts.focusKeyword).toBe("clases de salsa");
    expect(facts.keywords).toEqual(["clases de bachata", "academia de baile"]);
  });

  it("lists the home page and each published sub-page, never a hidden one", () => {
    expect(facts.routes.map((route) => route.path)).toEqual(["/", "/precios"]);
  });

  it("reports the title the site publishes: the headline on the home page, not the SEO title", () => {
    const [home, prices] = facts.routes;
    expect(home?.title).toBe("Clases de salsa y bachata en Valencia");
    expect(home?.description).toBe(DESCRIPTION);
    expect(prices?.title).toBe("Precios | Estudio Ritmo · Clases de baile en Valencia");
  });

  it("outlines the home page: headings in order, FAQ entries, images without alt text", () => {
    const home = facts.routes[0];
    expect(home?.headings).toEqual(["Clases de salsa y bachata en Valencia", "Quiénes somos", "Preguntas frecuentes"]);
    expect(home?.faqItems).toBe(3);
    expect(home?.schemaTypes).toEqual(["Organization", "WebSite", "FAQPage"]);
    expect(home?.imagesWithoutAlt).toBe(1);
  });

  it("counts a section's words from its heading and body text", () => {
    const about = facts.routes[0]?.sections.find((section) => section.id === "s-about");
    expect(about).toMatchObject({ type: "about", heading: "Quiénes somos", words: 9 });
    expect(about?.excerpt).toBe("Somos una escuela pequeña. Abrimos en 2015.");
  });

  it("reads text out of nested items and string lists, and ignores numbers", () => {
    const prices = facts.routes[1];
    // "Precios" + "Mensual" + "Dos clases por semana"
    expect(prices?.words).toBe(6);
  });

  it("knows what the business structured data carries", () => {
    expect(facts.identity).toEqual({ hasBlock: true, hasContact: true, hasAddress: true });
    expect(collectSiteFacts(makeSitePage({ business_name: undefined })).identity.hasBlock).toBe(false);
  });

  it("does not take the event block of a festival for its business details", () => {
    const festival = collectSiteFacts(
      makeSitePage({ business_name: undefined, business_type: "dance_event", start_date: "2027-03-05" }),
    );
    expect(festival.routes[0]?.schemaTypes).toContain("DanceEvent");
    expect(festival.identity.hasBlock).toBe(false);
  });

  it("uses the town of a hero location and falls back to the page title for the name", () => {
    const bare = collectSiteFacts(
      makeSitePage({ business_name: undefined, business_locality: undefined, location_text: "Barcelona, Spain" }),
    );
    expect(bare.locality).toBe("Barcelona");
    expect(bare.name).toBe("Clases de salsa y bachata en Valencia");
  });

  it("has no address or domain while the canonical URL is unset", () => {
    const facts = collectSiteFacts(makeSitePage({ canonical_url: undefined }));
    expect(facts.baseUrl).toBe("");
    expect(facts.domain).toBe("");
  });

  it("counts gallery images, the hero image and the logo when they lack alt text", () => {
    const page = makeSitePage({ hero_image: "https://cdn.example/hero.jpg", logo: "https://cdn.example/logo.png" });
    page.sections = [
      {
        id: "s-gallery",
        type: "enhanced_gallery",
        label: "Galería",
        show: true,
        sort_order: 0,
        layout: "card",
        content: {
          enhancedGalleryImages: [
            { url: "https://cdn.example/1.jpg", altText: "Clase de salsa" },
            { url: "https://cdn.example/2.jpg" },
          ],
        },
      },
    ] as unknown as typeof page.sections;
    expect(collectSiteFacts(page).routes[0]?.imagesWithoutAlt).toBe(3);
  });

  it("does not count code, addresses or alt text as words", () => {
    const page = makeSitePage({ title: "Hola", tagline: "" });
    page.sections = [
      {
        id: "s-code",
        type: "script",
        label: "",
        show: true,
        sort_order: 0,
        layout: "card",
        content: { scriptContent: "console.log('many many words here')", title: "Tracking" },
      },
      {
        id: "s-image",
        type: "image",
        label: "",
        show: true,
        sort_order: 1,
        layout: "card",
        content: { image: "https://cdn.example/a.jpg", altText: "Una sala de baile", caption: "La sala", title: "/sala" },
      },
    ] as unknown as typeof page.sections;
    // "Hola" + the caption "La sala"
    expect(collectSiteFacts(page).routes[0]?.words).toBe(3);
  });

  it("counts only what visitors see: an app-only section adds nothing while app mode is off", () => {
    const page = makeSitePage();
    const before = collectSiteFacts(page).routes[0];
    page.sections = [
      ...(page.sections ?? []),
      {
        id: "s-teams",
        type: "session_list",
        label: "Nuestros equipos de competición",
        show: true,
        sort_order: 99,
        layout: "card",
        content: { text: "<p>Muchas palabras que nadie ve en la web pública mientras la app está apagada.</p>" },
      },
    ] as unknown as typeof page.sections;
    const after = collectSiteFacts({ ...page, app_mode: false }).routes[0];
    expect(after?.words).toBe(before?.words);
    expect(after?.sections.map((section) => section.id)).not.toContain("s-teams");
    expect(collectSiteFacts({ ...page, app_mode: true }).routes[0]?.sections.map((section) => section.id)).toContain("s-teams");
  });
});

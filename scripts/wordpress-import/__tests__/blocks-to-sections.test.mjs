import { describe, it, expect } from "vitest";
import { parseBlocks, blocksToSections } from "../blocks-to-sections.mjs";

describe("parseBlocks", () => {
  it("parses a flat sequence of blocks", () => {
    const html = `<!-- wp:paragraph --><p>Hola</p><!-- /wp:paragraph -->
<!-- wp:separator --><hr/><!-- /wp:separator -->`;
    const blocks = parseBlocks(html);
    expect(blocks.map((b) => b.name)).toEqual(["paragraph", "separator"]);
    expect(blocks[0].innerHtml).toContain("<p>Hola</p>");
  });

  it("parses attrs JSON and nested inner blocks", () => {
    const html = `<!-- wp:columns --><div class="wp-block-columns"><!-- wp:column --><div><!-- wp:paragraph --><p>A</p><!-- /wp:paragraph --></div><!-- /wp:column --></div><!-- /wp:columns -->`;
    const [cols] = parseBlocks(html);
    expect(cols.name).toBe("columns");
    expect(cols.innerBlocks[0].name).toBe("column");
    expect(cols.innerBlocks[0].innerBlocks[0].name).toBe("paragraph");
  });

  it("handles self-closing (void) blocks", () => {
    const html = `<!-- wp:jetpack/input {"style":{}} /-->`;
    const [b] = parseBlocks(html);
    expect(b.name).toBe("jetpack/input");
    expect(b.innerBlocks).toEqual([]);
  });
});

describe("blocksToSections", () => {
  it("coalesces consecutive text blocks into one `about` section", () => {
    const html = `<!-- wp:heading --><h2>Título</h2><!-- /wp:heading -->
<!-- wp:paragraph --><p>Párrafo uno</p><!-- /wp:paragraph -->
<!-- wp:paragraph --><p>Párrafo dos</p><!-- /wp:paragraph -->`;
    const { sections } = blocksToSections(html);
    expect(sections).toHaveLength(1);
    expect(sections[0].type).toBe("about");
    expect(sections[0].content.text).toContain("<h2>Título</h2>");
    expect(sections[0].content.text).toContain("Párrafo dos");
  });

  it("maps an image block, collecting the upload URL", () => {
    const url = "https://terralivreresort.com/wp-content/uploads/2023/02/Banner.png";
    const html = `<!-- wp:image {"align":"full"} --><figure class="wp-block-image"><img src="${url}" alt="Banner"/></figure><!-- /wp:image -->`;
    const { sections, mediaUrls } = blocksToSections(html);
    expect(sections[0].type).toBe("image");
    expect(sections[0].content.image).toBe(url);
    expect(sections[0].content.altText).toBe("Banner");
    expect(sections[0].layout).toBe("full-width");
    expect(mediaUrls).toContain(url);
  });

  it("maps a tiled gallery to enhanced_gallery", () => {
    const html = `<!-- wp:jetpack/tiled-gallery {"ids":[1,2]} --><div class="wp-block-jetpack-tiled-gallery"><img src="https://x/wp-content/uploads/a.jpg"/><img src="https://x/wp-content/uploads/b.jpg"/></div><!-- /wp:jetpack/tiled-gallery -->`;
    const { sections } = blocksToSections(html);
    expect(sections[0].type).toBe("enhanced_gallery");
    expect(sections[0].content.enhancedGalleryImages).toHaveLength(2);
  });

  it("maps a YouTube embed (incl. shorts) to an html_block iframe", () => {
    const html = `<!-- wp:embed {"url":"https://www.youtube.com/shorts/cTD4TgfMfpk","providerNameSlug":"youtube"} --><figure><div class="wp-block-embed__wrapper">https://www.youtube.com/shorts/cTD4TgfMfpk</div></figure><!-- /wp:embed -->`;
    const { sections } = blocksToSections(html);
    expect(sections[0].type).toBe("html_block");
    expect(sections[0].content.htmlContent).toContain("youtube.com/embed/cTD4TgfMfpk");
  });

  it("maps a button and a whatsapp button", () => {
    const html = `<!-- wp:buttons --><div class="wp-block-buttons"><!-- wp:button --><div class="wp-block-button"><a href="https://terralivreresort.com/reservar/">Reservar</a></div><!-- /wp:button --></div><!-- /wp:buttons -->
<!-- wp:jetpack/whatsapp-button {"countryCode":"34","phoneNumber":"600123123","buttonText":"Escríbenos"} /-->`;
    const { sections } = blocksToSections(html);
    expect(sections[0].type).toBe("button");
    expect(sections[0].content.buttonLabel).toBe("Reservar");
    expect(sections[0].content.buttonType).toBe("url");
    expect(sections[1].content.buttonType).toBe("whatsapp");
    expect(sections[1].content.buttonTarget).toBe("34600123123");
  });

  it("maps a Jetpack contact form to a form section with fields", () => {
    const html = `<!-- wp:jetpack/contact-form {"subject":"SUSCRIPTOR"} --><div><!-- wp:jetpack/field-name {"required":true} --><div><!-- wp:jetpack/label {"label":"Nombre"} /--></div><!-- /wp:jetpack/field-name -->
<!-- wp:jetpack/field-email {"required":true} --><div><!-- wp:jetpack/label {"label":"Correo"} /--></div><!-- /wp:jetpack/field-email -->
<!-- wp:jetpack/button {"text":"CONTACTAR"} /--></div><!-- /wp:jetpack/contact-form -->`;
    const { sections } = blocksToSections(html);
    expect(sections[0].type).toBe("form");
    const types = sections[0].content.fields.map((f) => f.type);
    expect(types).toEqual(["text", "email"]);
    expect(sections[0].content.submitLabel).toBe("CONTACTAR");
  });

  it("maps a PDF file block to a downloads section", () => {
    const href = "https://terralivreresort.com/wp-content/uploads/2023/05/menu.pdf";
    const html = `<!-- wp:file {"href":"${href}"} --><div class="wp-block-file"><a href="${href}">Menú</a></div><!-- /wp:file -->`;
    const { sections, mediaUrls } = blocksToSections(html);
    expect(sections[0].type).toBe("downloads");
    expect(sections[0].content.files[0].url).toBe(href);
    expect(sections[0].content.files[0].fileType).toBe("application/pdf");
    expect(mediaUrls).toContain(href);
  });

  it("flattens columns and warns", () => {
    const html = `<!-- wp:columns --><div><!-- wp:column --><div><!-- wp:paragraph --><p>Izq</p><!-- /wp:paragraph --></div><!-- /wp:column --><!-- wp:column --><div><!-- wp:paragraph --><p>Der</p><!-- /wp:paragraph --></div><!-- /wp:column --></div><!-- /wp:columns -->`;
    const { sections, warnings } = blocksToSections(html);
    expect(sections).toHaveLength(1);
    expect(sections[0].content.text).toContain("Izq");
    expect(sections[0].content.text).toContain("Der");
    expect(warnings.some((w) => w.includes("multi-column"))).toBe(true);
  });

  it("drops trustindex + blog-loop blocks, keeps a warning for trustindex", () => {
    const html = `<!-- wp:query --><div><!-- wp:post-template --><div><!-- wp:post-title /--></div><!-- /wp:post-template --></div><!-- /wp:query -->
<!-- wp:shortcode -->[trustindex no-registration=google]<!-- /wp:shortcode -->`;
    const { sections, warnings } = blocksToSections(html);
    expect(sections).toHaveLength(0);
    expect(warnings.some((w) => w.includes("trustindex"))).toBe(true);
  });

  it("assigns sequential sort_order and a fresh uuid per section", () => {
    const html = `<!-- wp:paragraph --><p>A</p><!-- /wp:paragraph -->
<!-- wp:image --><figure><img src="https://x/wp-content/uploads/a.jpg"/></figure><!-- /wp:image -->`;
    const { sections } = blocksToSections(html);
    expect(sections.map((s) => s.sort_order)).toEqual([0, 1]);
    expect(sections[0].id).not.toBe(sections[1].id);
    expect(sections[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

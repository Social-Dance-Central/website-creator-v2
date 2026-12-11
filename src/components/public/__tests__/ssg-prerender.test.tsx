// @vitest-environment jsdom
/**
 * SSG prerender-parity gate (drift detector #1 + #4).
 *
 * The exported site is statically prerendered at build time (src/entry-server.tsx →
 * react-dom/static `prerender()`) and hydrated on the client. This test renders the
 * SAME public renderers the export uses — PublicLanding (home) and SectionPagePreview
 * (sub-page) — through the SAME `prerender()` API, so that:
 *
 *   1. Every section TYPE can render server-side without throwing. If a newly-added
 *      section reads a browser global during render (jsdom under prerender provides
 *      `window` but NOT `matchMedia`/IntersectionObserver) or otherwise can't SSR, it
 *      fails HERE instead of silently shipping a broken/blank published page. This is
 *      the regression net for the `window.matchMedia` and React #419 (lazy/Suspense)
 *      bugs found while building SSG.
 *   2. A structural snapshot of the prerendered section set catches a section
 *      silently dropping out of the exported output (drift detector #4).
 *
 * DELIBERATELY does NOT install a `window.matchMedia` shim (unlike the other
 * PublicLanding/SectionPagePreview tests): reproducing the export's bare-jsdom
 * prerender environment is the entire point — a shim would mask real SSR breakage.
 */
import { describe, it, expect } from "vitest";
import { prerender } from "react-dom/static";
import { StaticRouter } from "react-router";
import type { ReactElement } from "react";
import { PublicLanding } from "@/components/public/PublicLanding";
import InfoSection from "@/components/public/sections/InfoSection";
import { SectionPagePreview } from "@/components/public/SectionPagePreview";
import {
  ALL_SECTION_TYPES,
  APP_ONLY_SECTION_TYPES,
  APP_PAGE_SLUG,
  buildAppSubPage,
  buildKitchenSinkPage,
  buildSingleSectionPage,
  CHILD_PAGE_SLUG,
} from "@/test/fixtures/all-sections-page";

/** Render an element exactly as the export does: prerender() → read the web stream. */
async function prerenderToHtml(el: ReactElement): Promise<string> {
  const { prelude } = await prerender(el);
  return await new Response(prelude as unknown as BodyInit).text();
}

describe("SSG prerender: every section type renders server-side", () => {
  it.each([...ALL_SECTION_TYPES])(
    "prerenders a page whose only section is '%s' without throwing",
    async (type) => {
      const html = await prerenderToHtml(
        <StaticRouter location="/">
          <PublicLanding page={buildSingleSectionPage(type)} />
        </StaticRouter>,
      );
      // No type may fall through to SectionRenderer's UnknownSectionFallback.
      expect(html).not.toContain("Unknown section type");
      expect(html.length).toBeGreaterThan(0);
    },
  );
});

describe("SSG prerender: collapsed content", () => {
  it("ships the answers of closed FAQ items in the HTML, hidden", async () => {
    const html = await prerenderToHtml(
      <InfoSection
        items={[
          { title: "Open question", content: "<p>Open answer</p>", openByDefault: true },
          { title: "Closed question", content: "<p>Closed answer</p>" },
        ]}
      />,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const [open, closed] = [...doc.querySelectorAll('[data-slot="accordion-content"]')];
    expect(open?.textContent).toBe("Open answer");
    expect(open?.hasAttribute("hidden")).toBe(false);
    expect(closed?.textContent).toBe("Closed answer");
    expect(closed?.hasAttribute("hidden")).toBe(true);
  });
});

describe("SSG prerender: full kitchen-sink page + child page", () => {
  it("prerenders a page containing every section type at once", async () => {
    const html = await prerenderToHtml(
      <StaticRouter location="/">
        <PublicLanding page={buildKitchenSinkPage()} />
      </StaticRouter>,
    );
    expect(html).not.toContain("Unknown section type");
    // Real content resolved (not just empty shells / unresolved Suspense fallbacks).
    expect(html).toContain("Kitchen Sink");
    expect(html.length).toBeGreaterThan(500);
    // Accessibility + AI-readability: the prerendered home page ships exactly one
    // <main> landmark wrapping the primary content (Lighthouse landmark-one-main).
    expect((html.match(/<main[\s>]/g) ?? []).length).toBe(1);
  });

  it("prerenders a metadata-anchored child page via SectionPagePreview", async () => {
    const html = await prerenderToHtml(
      <StaticRouter location={`/${CHILD_PAGE_SLUG}`}>
        <SectionPagePreview page={buildKitchenSinkPage()} slug={CHILD_PAGE_SLUG} />
      </StaticRouter>,
    );
    expect(html).not.toContain("Unknown section type");
    expect(html.length).toBeGreaterThan(0);
    // Sub-pages also expose exactly one <main> landmark.
    expect((html.match(/<main[\s>]/g) ?? []).length).toBe(1);
  });

  // App-only types render nothing on a regular site (the kitchen-sink home), so they
  // are prerendered where they do render: an app-mode sub-page.
  it("prerenders every app-only section type on an app-mode sub-page", async () => {
    const html = await prerenderToHtml(
      <StaticRouter location={`/${APP_PAGE_SLUG}`}>
        <SectionPagePreview page={buildAppSubPage()} slug={APP_PAGE_SLUG} />
      </StaticRouter>,
    );
    expect(html).not.toContain("Unknown section type");
    expect(APP_ONLY_SECTION_TYPES.length).toBeGreaterThanOrEqual(4);
    for (const type of APP_ONLY_SECTION_TYPES) expect(html).toContain(`id="section-sec-${type}"`);
  });

  // Structural snapshot: the ordered set of section wrapper ids that actually render
  // on the home page. A section silently dropping out of the export shows up as a
  // reviewable diff here rather than shipping unnoticed.
  it("renders a stable set of section wrappers (structural drift snapshot)", async () => {
    const html = await prerenderToHtml(
      <StaticRouter location="/">
        <PublicLanding page={buildKitchenSinkPage()} />
      </StaticRouter>,
    );
    // SectionWrapper renders the DOM id as `section-${section.id}`; our fixture ids
    // are `sec-<type>`, so a rendered section appears as id="section-sec-<type>".
    const ids = [...html.matchAll(/id="section-(sec-[a-z_]+)"/g)].map((m) => m[1]);
    const uniqueSorted = [...new Set(ids)].sort();
    // Sanity: the home page must actually render a batch of sections, not zero.
    expect(uniqueSorted.length).toBeGreaterThan(15);
    expect(uniqueSorted).toMatchSnapshot();
  });
});

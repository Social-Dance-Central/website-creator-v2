/**
 * A fixed hero background renders at `-z-10`. For it to paint ABOVE the themed root's
 * own opaque page background (and so show through transparent "Default" sections), the
 * `data-theme-root` wrapper must be a stacking context. PageChrome adds
 * `isolation: isolate` there only when `hero_background_fixed` is set — verified here.
 */
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "@/types";

vi.mock("@/components/public/sections/SectionRenderer", () => ({ SectionRenderer: () => <div /> }));
vi.mock("@/components/public/hero/HeroSection", () => ({ HeroSection: () => <div /> }));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));

import { PublicLanding } from "@/components/public/PublicLanding";

function page(over: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Clínica Ando",
    sections: [],
    ...over,
  } as unknown as Page;
}

function themeRoot(): HTMLElement {
  return document.querySelector("[data-theme-root]") as HTMLElement;
}

beforeEach(() => {
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
});

describe("PageChrome — fixed-hero stacking context", () => {
  it("isolates the themed root when the hero background is fixed", () => {
    render(
      <MemoryRouter>
        <PublicLanding page={page({ hero_background_fixed: true })} />
      </MemoryRouter>,
    );
    expect(themeRoot().style.isolation).toBe("isolate");
  });

  it("leaves the stacking context untouched when the hero is not fixed", () => {
    render(
      <MemoryRouter>
        <PublicLanding page={page({ hero_background_fixed: false })} />
      </MemoryRouter>,
    );
    expect(themeRoot().style.isolation).toBe("");
  });

  it("defaults to no isolation when the flag is unset", () => {
    render(
      <MemoryRouter>
        <PublicLanding page={page()} />
      </MemoryRouter>,
    );
    expect(themeRoot().style.isolation).toBe("");
  });
});

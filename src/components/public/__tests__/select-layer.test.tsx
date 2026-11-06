/**
 * Round-6 APP-CONSIST-8: the site's `ui/select` popups (schedule level / category filters,
 * form selects) open on the public layer scale (`APP_Z.popup`, above the in-app banners and
 * the dialogs a select can open inside), not the vendored literal `z-50`. PageChrome provides
 * the layer to every select below it; `layerClassName` overrides it per call.
 */
import { describe, expect, it, vi, beforeAll } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SelectLayerProvider } from "@/components/ui/select-layer";
import { APP_Z } from "../app-layers";
import type { Page } from "@/types";

vi.mock("@/components/public/sections/SectionRenderer", () => ({ SectionRenderer: () => null }));
vi.mock("@/hooks/public/use-schema-org", () => ({ useSchemaOrg: vi.fn() }));
vi.mock("@/hooks/public/use-hash-scroll", () => ({ useHashScroll: vi.fn() }));
// Any section's select stands in for the hero here: PageChrome renders it inside <main>.
vi.mock("@/components/public/hero/HeroSection", async () => {
  const ui = await import("@/components/ui/select");
  return {
    HeroSection: () => (
      <ui.Select open defaultValue="a">
        <ui.SelectTrigger aria-label="Level"><ui.SelectValue /></ui.SelectTrigger>
        <ui.SelectContent><ui.SelectItem value="a">All levels</ui.SelectItem></ui.SelectContent>
      </ui.Select>
    ),
  };
});

import { PublicLanding } from "@/components/public/PublicLanding";

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

function OpenSelect({ layerClassName }: { layerClassName?: string }) {
  return (
    <Select open defaultValue="a">
      <SelectTrigger aria-label="Level"><SelectValue /></SelectTrigger>
      <SelectContent layerClassName={layerClassName}><SelectItem value="a">All levels</SelectItem></SelectContent>
    </Select>
  );
}

/** The positioner carries the stacking class (the popup inside it is `isolate`). */
const positionerClass = () => document.querySelector('[data-slot="select-content"]')?.parentElement?.className ?? "";

describe("ui/select layer", () => {
  it("keeps the vendored z-50 outside the public site (editor)", async () => {
    render(<OpenSelect />);
    await vi.waitFor(() => { expect(positionerClass()).toContain("z-50"); });
  });

  it("takes the provided layer, and an explicit layerClassName over it", async () => {
    const view = render(<SelectLayerProvider value={APP_Z.popup}><OpenSelect /></SelectLayerProvider>);
    await vi.waitFor(() => { expect(positionerClass()).toContain(APP_Z.popup); });
    expect(positionerClass()).not.toContain("z-50");
    view.unmount();
    render(<SelectLayerProvider value={APP_Z.popup}><OpenSelect layerClassName={APP_Z.dialog} /></SelectLayerProvider>);
    await vi.waitFor(() => { expect(positionerClass()).toContain(APP_Z.dialog); });
  });

  it("PageChrome puts every select on the site above the app banners and dialogs", async () => {
    const page = { id: "page-1", owner_id: "owner-1", title: "Fest", sections: [], show_hero: true } as unknown as Page;
    render(<MemoryRouter><PublicLanding page={page} isPreview={false} /></MemoryRouter>);
    await vi.waitFor(() => { expect(positionerClass()).toContain(APP_Z.popup); });
    expect(positionerClass()).not.toContain("z-50");
  });
});

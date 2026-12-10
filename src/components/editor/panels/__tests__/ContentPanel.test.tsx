/**
 * ContentPanel tests.
 *
 * ContentPanel is now split into four flat body components rendered by the
 * Personalise tab's PanelList (EditorSidebar supplies the group titles):
 *   HeroMainFields · HeroLayoutFields · HeroMediaFields · HeroEffectsFields
 *
 * These tests render the individual bodies directly. Store-state assertions
 * (updatePage called with X) are preserved from the pre-refactor suite; only
 * the element-finding was re-housed to the new flat layout (display toggles are
 * now accent chips = buttons instead of switch rows).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  HeroMainFields,
  HeroLayoutFields,
  HeroMediaFields,
} from "../ContentPanel";
import { EditorLanguageProvider, useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { createEditorStore } from "@/store";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

/** Test-only trigger that switches the shared EditorLanguageContext to a
 * non-default language, so a sibling component's `setT` exercises its
 * translations-write branch. */
function LanguageSwitcher() {
  const { setLanguage } = useEditorLanguage();
  return (
    <button type="button" onClick={() => { setLanguage("es"); }}>
      Switch to ES
    </button>
  );
}

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({
    content,
    onChange,
  }: {
    content: string;
    onChange: (v: string) => void;
  }) => (
    <textarea
      data-testid="rich-text-editor"
      value={content}
      onChange={(e) => {
        onChange(e.target.value);
      }}
    />
  ),
}));

vi.mock("@/components/editor/shared/ColorPickerPopover", () => ({
  ColorPickerPopover: () => null,
}));

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({
    value,
    onChange,
    label,
  }: {
    value: string;
    onChange: (url: string) => void;
    label: string;
  }) => (
    <div>
      <span>{label}</span>
      <input
        data-testid="image-upload"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  ),
}));

vi.mock("@/components/editor/shared/VideoUpload", () => ({
  VideoUpload: ({
    value,
    onChange,
    label,
  }: {
    value: string;
    onChange: (url: string) => void;
    label: string;
  }) => (
    <div>
      <span>{label}</span>
      <input
        data-testid="video-upload"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  ),
}));

vi.mock("@/hooks/public/use-effective-colors", () => ({
  useEffectiveColors: () => ({
    heading: "#111827",
    text: "#374151",
    primary: "#3B82F6",
    gradientEnd: "#8B5CF6",
  }),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

type BodyComponent = (props: { page: Page; storeApi: EditorStoreApi }) => React.ReactNode;

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Event",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function renderBody(Body: BodyComponent, page: Page) {
  const updatePage = vi.fn();
  const storeApi = {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;

  render(
    <EditorLanguageProvider>
      <Body page={page} storeApi={storeApi} />
    </EditorLanguageProvider>,
  );

  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ContentPanel bodies", () => {
  describe("text content fields (HeroMainFields)", () => {
    it("renders the Title input with the page title", () => {
      renderBody(HeroMainFields, makePage({ title: "Summer Festival" }));
      expect(screen.getByDisplayValue("Summer Festival")).toBeInTheDocument();
    });

    it("calls updatePage when title input is typed into", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ title: "" }));
      const titleInput = screen.getByPlaceholderText("My Amazing Dance Event");
      await user.type(titleInput, "Summer");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.stringContaining("S") }),
      );
    });

    it("renders the Location input", () => {
      renderBody(HeroMainFields, makePage({ location_text: "Barcelona, Spain" }));
      expect(screen.getByDisplayValue("Barcelona, Spain")).toBeInTheDocument();
    });

    it("calls updatePage when location input is typed into", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ location_text: "" }));
      const locInput = screen.getByPlaceholderText("Barcelona, Spain");
      await user.type(locInput, "London");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ location_text: expect.stringContaining("L") }),
      );
    });

    it("renders the Hero Image Alt Text input", () => {
      renderBody(HeroMainFields, makePage({ hero_image_alt: "Festival crowd" }));
      expect(screen.getByDisplayValue("Festival crowd")).toBeInTheDocument();
    });
  });

  describe("display chips (HeroMainFields)", () => {
    it("renders Title chip", () => {
      renderBody(HeroMainFields, makePage());
      expect(screen.getByRole("button", { name: "Title" })).toBeInTheDocument();
    });

    it("renders Tagline chip", () => {
      renderBody(HeroMainFields, makePage());
      expect(screen.getByRole("button", { name: "Tagline" })).toBeInTheDocument();
    });

    it("renders Location chip", () => {
      renderBody(HeroMainFields, makePage());
      expect(screen.getByRole("button", { name: "Location" })).toBeInTheDocument();
    });

    it("renders Dates chip", () => {
      renderBody(HeroMainFields, makePage());
      expect(screen.getByRole("button", { name: "Dates" })).toBeInTheDocument();
    });

    it("calls updatePage with show_hero_title=false when Title chip is toggled off", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ show_hero_title: true }));
      await user.click(screen.getByRole("button", { name: "Title" }));
      const lastCall = updatePage.mock.calls.at(-1)?.[0] as { show_hero_title: boolean };
      expect(lastCall.show_hero_title).toBe(false);
    });

    it("shows Media card chip only for split/right/stacked layouts", () => {
      renderBody(HeroMainFields, makePage({ hero_layout: "split" }));
      expect(screen.getByRole("button", { name: "Media card" })).toBeInTheDocument();
    });

    it("hides Media card chip for centered layout", () => {
      renderBody(HeroMainFields, makePage({ hero_layout: "centered" }));
      expect(screen.queryByRole("button", { name: "Media card" })).not.toBeInTheDocument();
    });

    it("calls updatePage with show_hero_logo=true when Logo chip is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ show_hero_logo: false }));
      await user.click(screen.getByRole("button", { name: "Logo" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_logo: true }),
      );
    });

    it("offers the home page logo upload only while the Logo chip is on", async () => {
      renderBody(HeroMainFields, makePage({ show_hero_logo: false }));
      expect(screen.queryByText("Home page logo")).not.toBeInTheDocument();
    });

    it("saves the home page logo as hero_logo", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ show_hero_logo: true }));
      expect(screen.getByText("Home page logo")).toBeInTheDocument();
      await user.type(screen.getByTestId("image-upload"), "h");
      expect(updatePage).toHaveBeenCalledWith({ hero_logo: "h" });
    });

    it("calls updatePage with show_hero_tagline=false when Tagline chip is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ show_hero_tagline: true }));
      await user.click(screen.getByRole("button", { name: "Tagline" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_tagline: false }),
      );
    });

    it("calls updatePage with show_hero_location=false when Location chip is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ show_hero_location: true }));
      await user.click(screen.getByRole("button", { name: "Location" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_location: false }),
      );
    });
  });

  describe("layout controls (HeroLayoutFields)", () => {
    it("calls updatePage when hero_layout changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroLayoutFields, makePage({ hero_layout: "centered" }));
      const selects = screen.getAllByRole("combobox");
      await user.click(selects[0]!);
      const splitOption = await screen.findByRole("option", { name: /Split \(Text Left\)/i });
      await user.click(splitOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_layout: "split" }),
      );
    });
  });

  describe("hero media (HeroMediaFields)", () => {
    it("shows the desktop and mobile Hero Image uploads (ChromeUpload)", () => {
      renderBody(HeroMediaFields, makePage({ hero_background_type: "image" }));
      // Two ChromeUpload boxes — each a button named "Upload <label>".
      expect(screen.getAllByRole("button", { name: /^Upload Hero image/ })).toHaveLength(2);
      expect(screen.getByText("Hero image")).toBeInTheDocument();
      expect(screen.getByText("Hero image (mobile)")).toBeInTheDocument();
    });

    it("calls updatePage with hero_image_mobile via the mobile upload's URL mode", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMediaFields, makePage({ hero_background_type: "image" }));
      // Switch the mobile upload (second) to URL mode, then type — main stays in
      // upload mode so the only textbox is the mobile URL control.
      const urlRadios = screen.getAllByRole("radio", { name: "URL" });
      await user.click(urlRadios[1]!);
      await user.type(screen.getByRole("textbox"), "m");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_image_mobile: expect.stringContaining("m") }),
      );
    });

    it("shows the Video Upload component when background type is video", () => {
      renderBody(HeroMediaFields, makePage({ hero_background_type: "video" }));
      expect(screen.getByTestId("video-upload")).toBeInTheDocument();
    });

    it("renders background blur range input", () => {
      renderBody(HeroMediaFields, makePage());
      expect(screen.getByText("Background blur")).toBeInTheDocument();
    });
  });

  describe("hero effects (HeroEffectsFields)", () => {
    it("renders Bottom Shadow toggle", () => {
      renderBody(HeroMediaFields, makePage());
      expect(screen.getByText("Bottom shadow")).toBeInTheDocument();
    });

    it("shows Shadow Intensity selector when shadow is enabled", () => {
      renderBody(HeroMediaFields, makePage({ hero_shadow_enabled: true }));
      expect(screen.getByText("Shadow intensity")).toBeInTheDocument();
    });

    it("hides Shadow Intensity selector when shadow is disabled", () => {
      renderBody(HeroMediaFields, makePage({ hero_shadow_enabled: false }));
      expect(screen.queryByText("Shadow intensity")).not.toBeInTheDocument();
    });

    it("calls updatePage with hero_shadow_enabled=false when Bottom Shadow is toggled off", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMediaFields, makePage({ hero_shadow_enabled: true }));
      const shadowSwitch = screen.getByRole("switch", { name: /Bottom Shadow/i });
      await user.click(shadowSwitch);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_shadow_enabled: false }),
      );
    });
  });

  describe("text content — date inputs (HeroMainFields)", () => {
    it("renders Start Date input", () => {
      renderBody(HeroMainFields, makePage());
      expect(screen.getByLabelText("Start date")).toBeInTheDocument();
    });

    it("renders End Date input", () => {
      renderBody(HeroMainFields, makePage());
      expect(screen.getByLabelText("End date")).toBeInTheDocument();
    });

    it("calls updatePage when hero_image_alt is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ hero_image_alt: "" }));
      await user.type(
        screen.getByPlaceholderText("Describe the hero image for SEO and accessibility"),
        "Festival crowd",
      );
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_image_alt: expect.stringContaining("F") }),
      );
    });
  });

  // C8 regression: setT's non-default-language branch used to derive the whole
  // `translations` blob from the `page` render-prop snapshot and write it back,
  // reverting any translation edit made by another surface since that render.
  describe("C8 regression — non-default-language stale-snapshot writes", () => {
    it("does not revert a concurrent translation edit when a sibling translated field is written", async () => {
      const user = userEvent.setup();
      const store = createEditorStore();
      store.getState().setPage(
        makePage({
          title: "Festival",
          tagline: "Base tagline",
          location_text: "Base location",
        }),
      );
      const rendered = store.getState().page as Page;

      render(
        <EditorLanguageProvider>
          <LanguageSwitcher />
          <HeroMainFields page={rendered} storeApi={store} />
        </EditorLanguageProvider>,
      );

      await user.click(screen.getByRole("button", { name: "Switch to ES" }));

      // Another surface (e.g. a second panel, or the same panel re-rendered
      // elsewhere) writes a DIFFERENT translated field for the same language
      // after this component rendered — simulating a concurrent edit.
      act(() => {
        store.getState().updatePage({
          translations: { es: { location_text: "Concurrent ES location" } },
        });
      });

      // Now edit the tagline field while still on the non-default language,
      // using the (still stale) `rendered` page prop captured at render time.
      fireEvent.change(screen.getByTestId("rich-text-editor"), {
        target: { value: "ES tagline" },
      });

      const page = store.getState().page as Page;
      // The concurrent edit to the sibling translation key survives …
      expect(page.translations?.es?.location_text).toBe("Concurrent ES location");
      // … and this field's edit was applied on top of the LIVE translations,
      // not written from the stale render snapshot.
      expect(page.translations?.es?.tagline).toBe("ES tagline");
    });
  });
});

describe("HeroMediaFields: descriptions visitors do not see", () => {
  it.each([
    [{ hero_background_type: "image", hero_image: "https://cdn.test/a.jpg" }, "Image description (alt text)", "hero_image_alt"],
    [{ hero_background_type: "video", hero_video: "https://cdn.test/a.mp4" }, "Video description", "hero_video_description"],
  ] as const)("describes the header's own media, and only when there is one", (media, label, field) => {
    const storeApi = createEditorStore();
    const updatePage = vi.spyOn(storeApi.getState(), "updatePage");
    const { rerender } = render(<HeroMediaFields page={{ id: "p1", ...media } as unknown as Page} storeApi={storeApi} />, { wrapper: EditorLanguageProvider });
    fireEvent.change(screen.getByLabelText(label), { target: { value: "A salsa class" } });
    expect(updatePage).toHaveBeenCalledWith({ [field]: "A salsa class" });
    rerender(<HeroMediaFields page={{ id: "p1", hero_background_type: media.hero_background_type } as unknown as Page} storeApi={storeApi} />);
    expect(screen.queryByLabelText(label)).toBeNull();
  });
});

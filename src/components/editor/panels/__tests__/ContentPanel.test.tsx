/**
 * ContentPanel tests.
 *
 * ContentPanel uses:
 * - EditorLanguageContext (for translatable fields)
 * - RichTextEditor (tiptap) — mocked
 * - ColorPickerPopover — mocked
 * - ImageUpload / VideoUpload — mocked
 * - useEffectiveColors — mocked
 *
 * The accordion opens "hero-layout", "hero-display", "hero-text" by default.
 * "hero-media" and "hero-effects" are collapsed; we click them open to test.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContentPanel } from "../ContentPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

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

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Event",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function renderPanel(page: Page) {
  const updatePage = vi.fn();
  const storeApi = {
    getState: () => ({ updatePage }),
  } as unknown as EditorStoreApi;

  render(
    <EditorLanguageProvider>
      <ContentPanel page={page} storeApi={storeApi} />
    </EditorLanguageProvider>,
  );

  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ContentPanel", () => {
  describe("accordion sections", () => {
    it("renders Layout & Height accordion item", () => {
      renderPanel(makePage());
      expect(screen.getByText("Layout & Height")).toBeInTheDocument();
    });

    it("renders Display Toggles accordion item", () => {
      renderPanel(makePage());
      expect(screen.getByText("Display Toggles")).toBeInTheDocument();
    });

    it("renders Text Content accordion item", () => {
      renderPanel(makePage());
      expect(screen.getByText("Text Content")).toBeInTheDocument();
    });

    it("renders Hero Media accordion item", () => {
      renderPanel(makePage());
      expect(screen.getByText("Hero Media")).toBeInTheDocument();
    });

    it("renders Hero Effects accordion item", () => {
      renderPanel(makePage());
      expect(screen.getByText("Hero Effects")).toBeInTheDocument();
    });
  });

  describe("text content fields (open by default)", () => {
    it("renders the Title input with the page title", () => {
      renderPanel(makePage({ title: "Summer Festival" }));
      expect(screen.getByDisplayValue("Summer Festival")).toBeInTheDocument();
    });

    it("calls updatePage when title input is typed into", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ title: "" }));
      const titleInput = screen.getByPlaceholderText("My Amazing Dance Event");
      await user.type(titleInput, "Summer");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.stringContaining("S") }),
      );
    });

    it("renders the Location input", () => {
      renderPanel(makePage({ location_text: "Barcelona, Spain" }));
      expect(screen.getByDisplayValue("Barcelona, Spain")).toBeInTheDocument();
    });

    it("calls updatePage when location input is typed into", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ location_text: "" }));
      const locInput = screen.getByPlaceholderText("Barcelona, Spain");
      await user.type(locInput, "London");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ location_text: expect.stringContaining("L") }),
      );
    });

    it("renders the Hero Image Alt Text input", () => {
      renderPanel(makePage({ hero_image_alt: "Festival crowd" }));
      expect(screen.getByDisplayValue("Festival crowd")).toBeInTheDocument();
    });
  });

  describe("display toggles (open by default)", () => {
    it("renders Show Title toggle", () => {
      renderPanel(makePage());
      expect(screen.getByText("Show Title")).toBeInTheDocument();
    });

    it("renders Show Tagline toggle", () => {
      renderPanel(makePage());
      expect(screen.getByText("Show Tagline")).toBeInTheDocument();
    });

    it("renders Show Location toggle", () => {
      renderPanel(makePage());
      expect(screen.getByText("Show Location")).toBeInTheDocument();
    });

    it("renders Show Dates toggle", () => {
      renderPanel(makePage());
      expect(screen.getByText("Show Dates")).toBeInTheDocument();
    });

    it("calls updatePage with show_hero_title=false when toggled off", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_hero_title: true }));
      const showTitleSwitch = screen.getByRole("switch", { name: /Show Title/i });
      await user.click(showTitleSwitch);
      const lastCall = updatePage.mock.calls.at(-1)?.[0] as { show_hero_title: boolean };
      expect(lastCall.show_hero_title).toBe(false);
    });

    it("shows Show Media Card toggle only for split/right/stacked layouts", () => {
      renderPanel(makePage({ hero_layout: "split" }));
      expect(screen.getByText("Show Media Card")).toBeInTheDocument();
    });

    it("hides Show Media Card toggle for centered layout", () => {
      renderPanel(makePage({ hero_layout: "centered" }));
      expect(screen.queryByText("Show Media Card")).not.toBeInTheDocument();
    });
  });

  describe("layout controls (open by default)", () => {
    it("calls updatePage when hero_layout changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_layout: "centered" }));
      // Layout & Height is open by default; first combobox is the layout select
      const selects = screen.getAllByRole("combobox");
      await user.click(selects[0]!);
      const splitOption = await screen.findByRole("option", { name: /Split \(Text Left\)/i });
      await user.click(splitOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_layout: "split" }),
      );
    });
  });

  describe("hero media (collapsed — must open first)", () => {
    it("shows the desktop and mobile Hero Image uploads after opening Hero Media", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ hero_background_type: "image" }));
      await user.click(screen.getByText("Hero Media"));
      expect(screen.getAllByTestId("image-upload")).toHaveLength(2);
      expect(screen.getByText("Hero Image")).toBeInTheDocument();
      expect(screen.getByText("Hero Image (Mobile)")).toBeInTheDocument();
    });

    it("calls updatePage with hero_image_mobile when the mobile hero image changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_background_type: "image" }));
      await user.click(screen.getByText("Hero Media"));
      // The second image-upload input is the mobile one (rendered after the main).
      const mobileInput = screen.getAllByTestId("image-upload")[1];
      if (!mobileInput) throw new Error("expected a mobile hero image upload input");
      await user.type(mobileInput, "m");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_image_mobile: expect.stringContaining("m") }),
      );
    });

    it("shows the Video Upload component when background type is video", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ hero_background_type: "video" }));
      await user.click(screen.getByText("Hero Media"));
      expect(screen.getByTestId("video-upload")).toBeInTheDocument();
    });
  });

  describe("hero effects (collapsed — must open first)", () => {
    it("renders Bottom Shadow toggle after opening Hero Effects", async () => {
      const user = userEvent.setup();
      renderPanel(makePage());
      await user.click(screen.getByText("Hero Effects"));
      expect(screen.getByText("Bottom Shadow")).toBeInTheDocument();
    });

    it("shows Shadow Intensity selector when shadow is enabled", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ hero_shadow_enabled: true }));
      await user.click(screen.getByText("Hero Effects"));
      expect(screen.getByText("Shadow Intensity")).toBeInTheDocument();
    });

    it("hides Shadow Intensity selector when shadow is disabled", async () => {
      const user = userEvent.setup();
      renderPanel(makePage({ hero_shadow_enabled: false }));
      await user.click(screen.getByText("Hero Effects"));
      expect(screen.queryByText("Shadow Intensity")).not.toBeInTheDocument();
    });

    it("calls updatePage with hero_shadow_enabled=false when Bottom Shadow is toggled off", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_shadow_enabled: true }));
      await user.click(screen.getByText("Hero Effects"));
      const shadowSwitch = screen.getByRole("switch", { name: /Bottom Shadow/i });
      await user.click(shadowSwitch);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_shadow_enabled: false }),
      );
    });
  });

  describe("display toggle interactions", () => {
    it("calls updatePage with show_hero_logo=true when Show Logo switch is clicked", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_hero_logo: false }));
      const logoSwitch = screen.getByRole("switch", { name: /Show Logo in Hero/i });
      await user.click(logoSwitch);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_logo: true }),
      );
    });

    it("calls updatePage with show_hero_tagline=false when tagline switch is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_hero_tagline: true }));
      const taglineSwitch = screen.getByRole("switch", { name: /Show Tagline/i });
      await user.click(taglineSwitch);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_tagline: false }),
      );
    });

    it("calls updatePage with show_hero_location=false when location switch is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_hero_location: true }));
      const locSwitch = screen.getByRole("switch", { name: /Show Location/i });
      await user.click(locSwitch);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_location: false }),
      );
    });
  });

  describe("text content — date inputs", () => {
    it("renders Start Date input", () => {
      renderPanel(makePage());
      expect(screen.getByLabelText("Start Date")).toBeInTheDocument();
    });

    it("renders End Date input", () => {
      renderPanel(makePage());
      expect(screen.getByLabelText("End Date")).toBeInTheDocument();
    });

    it("calls updatePage when hero_image_alt is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_image_alt: "" }));
      await user.type(
        screen.getByPlaceholderText("Describe the hero image for SEO and accessibility"),
        "Festival crowd",
      );
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_image_alt: expect.stringContaining("F") }),
      );
    });
  });

  describe("hero media — blur slider", () => {
    it("renders background blur range input after opening Hero Media", async () => {
      const user = userEvent.setup();
      renderPanel(makePage());
      await user.click(screen.getByText("Hero Media"));
      expect(screen.getByText("Background Blur")).toBeInTheDocument();
    });
  });
});

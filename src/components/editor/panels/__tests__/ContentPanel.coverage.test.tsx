/**
 * ContentPanel.coverage.test.tsx
 *
 * Gap-fill tests targeting uncovered branches in ContentPanel:
 * - hero_height select change
 * - hero_background_type select change (image→video)
 * - background blur range input change
 * - overlay opacity range input change
 * - hero_shadow_intensity select change when shadow is enabled
 * - show_hero_dates toggle
 * - show_media_card toggle (split layout)
 * - start_date / end_date date inputs
 * - hero_image_alt input
 * - setT for tagline (RichTextEditor onChange)
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContentPanel } from "../ContentPanel";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

// ── Mocks (verbatim from ContentPanel.test.tsx) ───────────────────────────────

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
      onChange={(e) => { onChange(e.target.value); }}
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
        onChange={(e) => { onChange(e.target.value); }}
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
        onChange={(e) => { onChange(e.target.value); }}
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

// ── Helpers ───────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-cp-cov",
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

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("ContentPanel coverage gaps", () => {
  describe("hero height select", () => {
    it("calls updatePage with hero_height when a different height is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_height: "full" }));
      const selects = screen.getAllByRole("combobox");
      // Second combobox is the hero_height select
      await user.click(selects[1]!);
      const largeOption = await screen.findByRole("option", { name: /Large \(85%\)/i });
      await user.click(largeOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_height: "large" }),
      );
    });
  });

  describe("hero background type select", () => {
    it("calls updatePage with hero_background_type=video when Video is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_background_type: "image" }));
      await user.click(screen.getByText("Hero Media"));
      const mediaSelects = screen.getAllByRole("combobox");
      // The background type select is the last combobox in the collapsed-then-opened section
      const bgTypeSelect = mediaSelects[mediaSelects.length - 1]!;
      await user.click(bgTypeSelect);
      const videoOption = await screen.findByRole("option", { name: /Video/i });
      await user.click(videoOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_background_type: "video" }),
      );
    });
  });

  describe("background blur range input", () => {
    it("calls updatePage with hero_blur when the blur slider is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_blur: 0 }));
      await user.click(screen.getByText("Hero Media"));
      const blurSlider = screen.getByRole("slider");
      fireEvent.change(blurSlider, { target: { value: "10" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_blur: 10 }),
      );
    });
  });

  describe("overlay opacity range input", () => {
    it("calls updatePage with hero_overlay_opacity when the opacity slider is changed", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_overlay_opacity: 50 }));
      await user.click(screen.getByText("Hero Effects"));
      const sliders = document.querySelectorAll('input[type="range"]');
      // First slider in hero-effects is overlay opacity
      const opacitySlider = sliders[0] as HTMLInputElement;
      fireEvent.change(opacitySlider, { target: { value: "75" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_overlay_opacity: 75 }),
      );
    });
  });

  describe("hero shadow intensity select", () => {
    it("calls updatePage with hero_shadow_intensity when a different intensity is chosen", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ hero_shadow_enabled: true, hero_shadow_intensity: "normal" }),
      );
      await user.click(screen.getByText("Hero Effects"));
      // Shadow intensity select appears after Bottom Shadow toggle (enabled)
      const selects = screen.getAllByRole("combobox");
      const intensitySelect = selects[selects.length - 1]!;
      await user.click(intensitySelect);
      const strongOption = await screen.findByRole("option", { name: /Strong/i });
      await user.click(strongOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_shadow_intensity: "strong" }),
      );
    });
  });

  describe("show_hero_dates toggle", () => {
    it("calls updatePage with show_hero_dates=false when the Dates switch is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ show_hero_dates: true }));
      const datesSwitch = screen.getByRole("switch", { name: /Show Dates/i });
      await user.click(datesSwitch);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_dates: false }),
      );
    });
  });

  describe("show_media_card toggle", () => {
    it("calls updatePage with show_media_card when the Media Card switch is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(
        makePage({ hero_layout: "split", show_media_card: false }),
      );
      const mediaCardSwitch = screen.getByRole("switch", {
        name: /Show Media Card/i,
      });
      await user.click(mediaCardSwitch);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_media_card: true }),
      );
    });
  });

  describe("start_date / end_date inputs", () => {
    it("calls updatePage with a valid ISO string when start_date is set", async () => {
      const { updatePage } = renderPanel(makePage());
      const startInput = screen.getByLabelText("Start Date");
      fireEvent.change(startInput, { target: { value: "2025-01-15" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          start_date: expect.stringContaining("2025-01-15"),
        }),
      );
    });

    it("calls updatePage with undefined when start_date is cleared", async () => {
      const { updatePage } = renderPanel(
        makePage({ start_date: "2025-01-15T00:00:00.000Z" }),
      );
      const startInput = screen.getByLabelText("Start Date");
      fireEvent.change(startInput, { target: { value: "" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ start_date: undefined }),
      );
    });

    it("calls updatePage with a valid ISO string when end_date is set", async () => {
      const { updatePage } = renderPanel(makePage());
      const endInput = screen.getByLabelText("End Date");
      fireEvent.change(endInput, { target: { value: "2025-01-20" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          end_date: expect.stringContaining("2025-01-20"),
        }),
      );
    });

    it("calls updatePage with undefined when end_date is cleared", async () => {
      const { updatePage } = renderPanel(
        makePage({ end_date: "2025-01-20T00:00:00.000Z" }),
      );
      const endInput = screen.getByLabelText("End Date");
      fireEvent.change(endInput, { target: { value: "" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ end_date: undefined }),
      );
    });
  });

  describe("tagline RichTextEditor onChange", () => {
    it("calls updatePage with tagline when RichTextEditor fires onChange", async () => {
      const { updatePage } = renderPanel(makePage({ tagline: "" }));
      const rte = screen.getByTestId("rich-text-editor");
      fireEvent.change(rte, { target: { value: "<p>New tagline</p>" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ tagline: "<p>New tagline</p>" }),
      );
    });
  });

  describe("hero_layout left/right/stacked/minimal options", () => {
    it("calls updatePage with hero_layout=left when Left Aligned is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_layout: "centered" }));
      const selects = screen.getAllByRole("combobox");
      await user.click(selects[0]!);
      const leftOption = await screen.findByRole("option", {
        name: /Left Aligned/i,
      });
      await user.click(leftOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_layout: "left" }),
      );
    });

    it("calls updatePage with hero_layout=minimal when Minimal is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderPanel(makePage({ hero_layout: "centered" }));
      const selects = screen.getAllByRole("combobox");
      await user.click(selects[0]!);
      const minimalOption = await screen.findByRole("option", {
        name: /Minimal/i,
      });
      await user.click(minimalOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_layout: "minimal" }),
      );
    });
  });
});

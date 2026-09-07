/**
 * ContentPanel.coverage.test.tsx
 *
 * Gap-fill tests targeting uncovered branches across the four hero body
 * components (post-refactor: HeroMainFields / HeroLayoutFields / HeroMediaFields
 * / HeroEffectsFields). Store-state assertions preserved from the pre-refactor
 * suite; element-finding re-housed to the flat body layout.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  HeroMainFields,
  HeroLayoutFields,
  HeroMediaFields,
} from "../ContentPanel";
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

type BodyComponent = (props: { page: Page; storeApi: EditorStoreApi }) => React.ReactNode;

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-cp-cov",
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

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("ContentPanel coverage gaps", () => {
  describe("hero height select (HeroLayoutFields)", () => {
    it("calls updatePage with hero_height when a different height is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroLayoutFields, makePage({ hero_height: "full" }));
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

  describe("hero background type select (HeroMediaFields)", () => {
    it("calls updatePage with hero_background_type=video when Video is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMediaFields, makePage({ hero_background_type: "image" }));
      const bgTypeSelect = screen.getAllByRole("combobox")[0]!;
      await user.click(bgTypeSelect);
      const videoOption = await screen.findByRole("option", { name: /Video/i });
      await user.click(videoOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_background_type: "video" }),
      );
    });
  });

  describe("background blur slider (HeroMediaFields)", () => {
    it("calls updatePage with hero_blur when the blur slider steps up", () => {
      const { updatePage } = renderBody(HeroMediaFields, makePage({ hero_blur: 0 }));
      // Two sliders now (blur, then overlay); blur is first. ChromeSlider is a real
      // role=slider — an arrow key steps it (step 1 → 0 becomes 1).
      const blurSlider = screen.getAllByRole("slider")[0]!;
      blurSlider.focus();
      fireEvent.keyDown(blurSlider, { key: "ArrowRight" });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_blur: 1 }),
      );
    });
  });

  describe("overlay opacity slider (HeroMediaFields — effects merged)", () => {
    it("calls updatePage with hero_overlay_opacity when the opacity slider steps up", () => {
      const { updatePage } = renderBody(HeroMediaFields, makePage({ hero_overlay_opacity: 50 }));
      const opacitySlider = screen.getAllByRole("slider")[1]!; // second slider
      opacitySlider.focus();
      fireEvent.keyDown(opacitySlider, { key: "ArrowRight" }); // step 5 → 55
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_overlay_opacity: 55 }),
      );
    });
  });

  describe("hero shadow intensity select (HeroMediaFields — effects merged)", () => {
    it("calls updatePage with hero_shadow_intensity when a different intensity is chosen", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(
        HeroMediaFields,
        makePage({ hero_shadow_enabled: true, hero_shadow_intensity: "normal" }),
      );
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

  describe("show_hero_dates chip (HeroMainFields)", () => {
    it("calls updatePage with show_hero_dates=false when the Dates chip is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroMainFields, makePage({ show_hero_dates: true }));
      await user.click(screen.getByRole("button", { name: "Dates" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_hero_dates: false }),
      );
    });
  });

  describe("show_media_card chip (HeroMainFields)", () => {
    it("calls updatePage with show_media_card when the Media card chip is toggled", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(
        HeroMainFields,
        makePage({ hero_layout: "split", show_media_card: false }),
      );
      await user.click(screen.getByRole("button", { name: "Media card" }));
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ show_media_card: true }),
      );
    });
  });

  describe("start_date / end_date inputs (HeroMainFields)", () => {
    it("calls updatePage with a valid ISO string when start_date is set", () => {
      const { updatePage } = renderBody(HeroMainFields, makePage());
      const startInput = screen.getByLabelText("Start date");
      fireEvent.change(startInput, { target: { value: "2025-01-15" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          start_date: expect.stringContaining("2025-01-15"),
        }),
      );
    });

    it("calls updatePage with undefined when start_date is cleared", () => {
      const { updatePage } = renderBody(
        HeroMainFields,
        makePage({ start_date: "2025-01-15T00:00:00.000Z" }),
      );
      const startInput = screen.getByLabelText("Start date");
      fireEvent.change(startInput, { target: { value: "" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ start_date: undefined }),
      );
    });

    it("calls updatePage with a valid ISO string when end_date is set", () => {
      const { updatePage } = renderBody(HeroMainFields, makePage());
      const endInput = screen.getByLabelText("End date");
      fireEvent.change(endInput, { target: { value: "2025-01-20" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({
          end_date: expect.stringContaining("2025-01-20"),
        }),
      );
    });

    it("calls updatePage with undefined when end_date is cleared", () => {
      const { updatePage } = renderBody(
        HeroMainFields,
        makePage({ end_date: "2025-01-20T00:00:00.000Z" }),
      );
      const endInput = screen.getByLabelText("End date");
      fireEvent.change(endInput, { target: { value: "" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ end_date: undefined }),
      );
    });
  });

  describe("tagline RichTextEditor onChange (HeroMainFields)", () => {
    it("calls updatePage with tagline when RichTextEditor fires onChange", () => {
      const { updatePage } = renderBody(HeroMainFields, makePage({ tagline: "" }));
      const rte = screen.getByTestId("rich-text-editor");
      fireEvent.change(rte, { target: { value: "<p>New tagline</p>" } });
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ tagline: "<p>New tagline</p>" }),
      );
    });
  });

  describe("hero_layout left/minimal options (HeroLayoutFields)", () => {
    it("calls updatePage with hero_layout=left when Left Aligned is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroLayoutFields, makePage({ hero_layout: "centered" }));
      const selects = screen.getAllByRole("combobox");
      await user.click(selects[0]!);
      const leftOption = await screen.findByRole("option", { name: /Left Aligned/i });
      await user.click(leftOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_layout: "left" }),
      );
    });

    it("calls updatePage with hero_layout=minimal when Minimal is selected", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderBody(HeroLayoutFields, makePage({ hero_layout: "centered" }));
      const selects = screen.getAllByRole("combobox");
      await user.click(selects[0]!);
      const minimalOption = await screen.findByRole("option", { name: /Minimal/i });
      await user.click(minimalOption);
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ hero_layout: "minimal" }),
      );
    });
  });
});

/**
 * SectionBackgroundEditor tests.
 *
 * Mocks: ImageUpload, VideoUpload (heavy upload components).
 * DividerSelector is exercised through the real component.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SectionBackgroundEditor } from "../SectionBackgroundEditor";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ onChange, label }: { onChange: (url: string) => void; label?: string }) => (
    <div data-testid="image-upload">
      <button onClick={() => { onChange("https://cdn.example.com/bg.jpg"); }}>
        {`Mock Image Upload: ${label ?? ""}`}
      </button>
    </div>
  ),
}));

vi.mock("@/components/editor/shared/VideoUpload", () => ({
  VideoUpload: ({ onChange }: { onChange: (url: string) => void }) => (
    <div data-testid="video-upload">
      <button onClick={() => { onChange("https://cdn.example.com/bg.mp4"); }}>
        Mock Video Upload
      </button>
    </div>
  ),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(
  props: Partial<Parameters<typeof SectionBackgroundEditor>[0]> = {},
) {
  const onChange = props.onChange ?? vi.fn();
  render(
    <SectionBackgroundEditor
      sectionId="s1"
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange: onChange as ReturnType<typeof vi.fn> };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("SectionBackgroundEditor", () => {
  describe("rendering", () => {
    it("renders Background heading", () => {
      setup();
      expect(screen.getByText("Background")).toBeInTheDocument();
    });

    it("renders Background Type select", () => {
      setup();
      expect(screen.getByLabelText("Background type")).toBeInTheDocument();
    });

    it("renders DividerSelector with Bottom Divider label", () => {
      setup();
      expect(screen.getByText("Bottom divider")).toBeInTheDocument();
    });

    it("does not render solid color field for default background type", () => {
      setup({ backgroundType: "default" });
      // ColorField for background color should not be present
      expect(screen.queryByText("Color")).not.toBeInTheDocument();
    });
  });

  describe("background type — solid", () => {
    it("renders Color field when backgroundType is solid", () => {
      setup({ backgroundType: "solid" });
      expect(screen.getByText("Color")).toBeInTheDocument();
    });
  });

  describe("background type — gradient", () => {
    it("renders Gradient Start and Gradient End color fields", () => {
      setup({ backgroundType: "gradient" });
      expect(screen.getByText("Gradient start")).toBeInTheDocument();
      expect(screen.getByText("Gradient end")).toBeInTheDocument();
    });
  });

  describe("background type — image", () => {
    it("renders a desktop and a mobile ImageUpload", () => {
      setup({ backgroundType: "image" });
      expect(screen.getAllByTestId("image-upload")).toHaveLength(2);
      expect(
        screen.getByRole("button", { name: "Mock Image Upload: Background image" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Mock Image Upload: Background image (mobile)" }),
      ).toBeInTheDocument();
    });

    it("renders Overlay Darkness label and range input", () => {
      setup({ backgroundType: "image" });
      expect(screen.getByText("Overlay darkness")).toBeInTheDocument();
      expect(screen.getByRole("slider")).toBeInTheDocument();
    });

    it("renders overlay percentage display", () => {
      setup({ backgroundType: "image", overlayOpacity: 40 });
      expect(screen.getByText("40%")).toBeInTheDocument();
    });

    it("calls onChange with updated overlay_opacity when slider changes", () => {
      const onChange = vi.fn();
      setup({ backgroundType: "image", overlayOpacity: 50, onChange });
      const slider = screen.getByRole("slider");
      slider.focus();
      fireEvent.keyDown(slider, { key: "ArrowRight" });
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ overlay_opacity: 55 }),
      );
    });

    it("calls onChange with background_image url when the desktop ImageUpload fires", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      setup({ backgroundType: "image", onChange });
      await user.click(
        screen.getByRole("button", { name: "Mock Image Upload: Background image" }),
      );
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ background_image: "https://cdn.example.com/bg.jpg" }),
      );
    });

    it("calls onChange with background_image_mobile url when the mobile ImageUpload fires", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      setup({ backgroundType: "image", onChange });
      await user.click(
        screen.getByRole("button", { name: "Mock Image Upload: Background image (mobile)" }),
      );
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ background_image_mobile: "https://cdn.example.com/bg.jpg" }),
      );
    });

    it("offers 'Show the whole image' once an image is set and writes background_image_whole", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      setup({ backgroundType: "image", backgroundImage: "https://cdn.example.com/bg.jpg", onChange });
      const toggle = screen.getByRole("switch", { name: "Show the whole image" });
      expect(toggle).toHaveAttribute("aria-checked", "false");
      await user.click(toggle);
      expect(onChange).toHaveBeenCalledWith({ background_image_whole: true });
    });

    it("hides 'Show the whole image' until an image is chosen", () => {
      setup({ backgroundType: "image" });
      expect(screen.queryByRole("switch", { name: "Show the whole image" })).toBeNull();
    });
  });

  describe("background type — video", () => {
    it("renders VideoUpload component", () => {
      setup({ backgroundType: "video" });
      expect(screen.getByTestId("video-upload")).toBeInTheDocument();
    });

    it("renders Overlay Darkness label for video type", () => {
      setup({ backgroundType: "video" });
      expect(screen.getByText("Overlay darkness")).toBeInTheDocument();
    });

    it("calls onChange with background_video url when VideoUpload mock fires", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      setup({ backgroundType: "video", onChange });
      await user.click(screen.getByRole("button", { name: "Mock Video Upload" }));
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ background_video: "https://cdn.example.com/bg.mp4" }),
      );
    });
  });

  describe("background type select interaction", () => {
    it("calls onChange with background_type when a new type is selected", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      setup({ backgroundType: "default", onChange });
      // Open the select
      const trigger = screen.getByRole("combobox");
      await user.click(trigger);
      // Select Solid Color — findByRole retries until the base-ui portal
      // listbox renders (getByRole can race the async open in jsdom).
      const solidOption = await screen.findByRole("option", { name: "Solid Color" });
      await user.click(solidOption);
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ background_type: "solid" }),
      );
    });
  });
});

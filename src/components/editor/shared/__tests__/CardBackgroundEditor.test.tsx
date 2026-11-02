/**
 * CardBackgroundEditor: each background type exposes its own controls and every control writes
 * the matching `card_*` field (image sets a default focal on first upload; clearing it does not).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CardBackgroundEditor } from "../CardBackgroundEditor";
import { DEFAULT_FOCAL } from "@/lib/public/focal-point";

vi.mock("../ColorPickerPopover", () => ({ ColorPickerPopover: () => null }));
vi.mock("../ImageUpload", () => ({
  ImageUpload: ({ label, value, onChange }: { label: string; value?: string; onChange: (url: string) => void }) => (
    <div>
      <button type="button" onClick={() => { onChange("https://img.test/a.png"); }}>{`set ${label}`}</button>
      <button type="button" onClick={() => { onChange(""); }}>{`clear ${label}`}</button>
      <span data-testid="image-value">{value}</span>
    </div>
  ),
}));
vi.mock("../VideoUpload", () => ({
  VideoUpload: ({ label, onChange }: { label: string; onChange: (url: string) => void }) => (
    <button type="button" onClick={() => { onChange("https://img.test/v.mp4"); }}>{`set ${label}`}</button>
  ),
}));

const onChange = vi.fn();
beforeEach(() => {
  onChange.mockReset();
});

describe("type selector", () => {
  it("writes the chosen background type", async () => {
    render(<CardBackgroundEditor onChange={onChange} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Card background" }));
    await userEvent.click(await screen.findByRole("option", { name: "Transparent" }));
    expect(onChange).toHaveBeenCalledWith({ card_background_type: "transparent" });
  });

  it("shows no type-specific controls for the theme default or transparent", () => {
    const { rerender } = render(<CardBackgroundEditor onChange={onChange} />);
    expect(screen.queryByText("Gradient start")).not.toBeInTheDocument();
    expect(screen.queryByText("Overlay darkness")).not.toBeInTheDocument();
    rerender(<CardBackgroundEditor backgroundType="transparent" onChange={onChange} />);
    expect(screen.queryByText("Color")).not.toBeInTheDocument();
  });
});

describe("solid / gradient", () => {
  it("shows the colour field for solid", () => {
    render(<CardBackgroundEditor backgroundType="solid" backgroundColor="#112233" onChange={onChange} />);
    expect(screen.getByText("Color")).toBeInTheDocument();
  });

  it("previews the gradient with fallbacks for unset ends", () => {
    const { container } = render(<CardBackgroundEditor backgroundType="gradient" gradientStart="#ff0000" gradientEndDefault="#00ff00" onChange={onChange} />);
    const preview = container.querySelector<HTMLElement>("div.h-16");
    expect(preview?.style.background).toContain("linear-gradient(135deg");
    expect(preview?.style.background).toContain("#ff0000");
    expect(preview?.style.background).toContain("#00ff00");
  });
});

describe("image", () => {
  it("sets the image together with a default focal point", async () => {
    render(<CardBackgroundEditor backgroundType="image" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "set Card image" }));
    expect(onChange).toHaveBeenCalledWith({ card_background_image: "https://img.test/a.png", card_background_image_focal: DEFAULT_FOCAL });
  });

  it("keeps an existing focal point when replacing the image", async () => {
    render(<CardBackgroundEditor backgroundType="image" backgroundImage="https://img.test/old.png" backgroundImageFocal={{ x: 0.1, y: 0.9 }} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "set Card image" }));
    expect(onChange).toHaveBeenCalledWith({ card_background_image: "https://img.test/a.png", card_background_image_focal: { x: 0.1, y: 0.9 } });
  });

  it("clearing the image writes only the image field", async () => {
    render(<CardBackgroundEditor backgroundType="image" backgroundImage="https://img.test/old.png" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "clear Card image" }));
    expect(onChange).toHaveBeenCalledWith({ card_background_image: "" });
  });

  it("offers the focal picker and a darkened preview only once an image exists", () => {
    const { rerender, container } = render(<CardBackgroundEditor backgroundType="image" onChange={onChange} />);
    expect(screen.queryByRole("application")).not.toBeInTheDocument();
    expect(screen.queryByText("Preview Text")).not.toBeInTheDocument();
    rerender(<CardBackgroundEditor backgroundType="image" backgroundImage="https://img.test/a.png" overlayOpacity={40} onChange={onChange} />);
    expect(screen.getByRole("application")).toBeInTheDocument();
    expect(screen.getByText("Preview Text")).toBeInTheDocument();
    expect(container.querySelector<HTMLElement>(".bg-black")?.style.opacity).toBe("0.4");
  });

  it("moves the focal point with the keyboard", () => {
    render(<CardBackgroundEditor backgroundType="image" backgroundImage="https://img.test/a.png" backgroundImageFocal={{ x: 0.5, y: 0.5 }} onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("application"), { key: "End" });
    expect(onChange).toHaveBeenCalledWith({ card_background_image_focal: { x: 1, y: 1 } });
  });
});

describe("video + shared controls", () => {
  it("sets the video", async () => {
    render(<CardBackgroundEditor backgroundType="video" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "set Card video" }));
    expect(onChange).toHaveBeenCalledWith({ card_background_video: "https://img.test/v.mp4" });
  });

  it("toggles the transparent border", async () => {
    render(<CardBackgroundEditor hideBorder={false} onChange={onChange} />);
    await userEvent.click(screen.getByRole("switch", { name: /Transparent card border/ }));
    expect(onChange).toHaveBeenCalledWith({ card_hide_border: true });
  });

  it("renders flat without the heading when hosted in a panel group", () => {
    render(<CardBackgroundEditor hideHeading onChange={onChange} />);
    expect(screen.getAllByText("Card background")).toHaveLength(1);
  });

  it("shows the standalone heading otherwise", () => {
    render(<CardBackgroundEditor onChange={onChange} />);
    expect(screen.getAllByText("Card background").length).toBeGreaterThanOrEqual(2);
  });
});

/**
 * InstagramExport (rendered on its own): layout JSON upload / validation / removal / template
 * download, the "open the preview first" guard, create -> per-image download / share / download-all,
 * and clearing. The poster renderer (canvas) is the seam; everything the user sees is real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstagramExport } from "../InstagramExport";
import { DEFAULT_POSTER_LAYOUT, POSTER_LAYOUT_MAX_BYTES, posterLayoutJson } from "@/lib/editor/poster-layout";
import type { PublicSchedule } from "@/lib/public/schedule";

const renderDayPosters = vi.hoisted(() => vi.fn());
vi.mock("@/lib/editor/schedule-poster", () => ({ renderDayPosters }));
vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label, value, onChange }: { label: string; value: string; onChange: (url: string) => void }) => (
    <button type="button" data-value={value} onClick={() => { onChange(`https://img.test/${label}.png`); }}>{`upload ${label}`}</button>
  ),
}));

const schedule = {
  days: [{ id: "fri", label: "Friday" }, { id: "sat", label: "Saturday" }, { id: "sun", label: "Sunday" }],
  rooms: [], categories: [], levels: [], teams: [], artists: [],
  sessions: [{ id: "a", dayId: "fri", title: "A", artists: "", roomId: "all" }, { id: "b", dayId: "sat", title: "B", artists: "", roomId: "all" }],
  allRoomsLabel: "All", showLegend: false, showFilters: false, enableBookmarks: false, teamGlow: false,
} as unknown as PublicSchedule;

const poster = (dayId: string, label: string) => ({ dayId, label, slug: label.toLowerCase(), blob: new Blob(["png"], { type: "image/png" }), width: 1080, height: 1350 });

function mount(props: Partial<React.ComponentProps<typeof InstagramExport>> = {}) {
  const handlers = { onBackgroundChange: vi.fn(), onLogoChange: vi.fn(), onLayoutChange: vi.fn() };
  const view = render(
    <InstagramExport
      pageId="p1" pageSlug="fest" schedule={schedule} background="" exportLogo="" appName="Fest" language="en"
      {...handlers} {...props}
    />,
  );
  return { ...view, ...handlers };
}

/** An element carrying the theme root, as the live preview would. */
function addPreviewRoot() {
  const root = document.createElement("div");
  root.setAttribute("data-theme-root", "");
  root.id = "preview-root";
  document.body.appendChild(root);
}

function layoutFile(text: string) {
  return new File([text], "layout.json", { type: "application/json" });
}

beforeEach(() => {
  vi.clearAllMocks();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:poster-${String((n += 1))}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  document.getElementById("preview-root")?.remove();
  vi.restoreAllMocks();
});

describe("layout JSON", () => {
  it("saves a valid uploaded layout", async () => {
    const { onLayoutChange } = mount();
    const input = screen.getByLabelText("Layout JSON file");
    fireEvent.change(input, { target: { files: [layoutFile(posterLayoutJson(DEFAULT_POSTER_LAYOUT))] } });
    await waitFor(() => { expect(onLayoutChange).toHaveBeenCalledTimes(1); });
    expect(onLayoutChange.mock.calls[0]?.[0]).toMatchObject({});
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lists the settings it had to ignore", async () => {
    const { onLayoutChange } = mount();
    fireEvent.change(screen.getByLabelText("Layout JSON file"), { target: { files: [layoutFile(JSON.stringify({ bogusKey: 1, version: "nope" }))] } });
    await waitFor(() => { expect(onLayoutChange).toHaveBeenCalled(); });
    expect(await screen.findByRole("status")).toHaveTextContent("Some settings were ignored:");
  });

  it("describes each dropped key through the translated catalog, not zod's English text", async () => {
    const { onLayoutChange } = mount();
    fireEvent.change(screen.getByLabelText("Layout JSON file"), { target: { files: [layoutFile(JSON.stringify({ grid: { mode: "diagonal" }, header: { daySize: 5 } }))] } });
    await waitFor(() => { expect(onLayoutChange).toHaveBeenCalled(); });
    const note = await screen.findByRole("status");
    expect(note).toHaveTextContent("grid.mode: not one of the allowed choices");
    expect(note).toHaveTextContent("header.daySize: out of range, too long or too many");
    expect(note).not.toHaveTextContent(/Invalid option|Too small|expected/i);
  });

  it("refuses a layout file over the size cap without reading or saving it", async () => {
    const { onLayoutChange } = mount();
    const big = layoutFile(" ".repeat(POSTER_LAYOUT_MAX_BYTES + 1));
    fireEvent.change(screen.getByLabelText("Layout JSON file"), { target: { files: [big] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("That file is too large (the limit is 256 kB).");
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it("rejects text that is not JSON without saving anything", async () => {
    const { onLayoutChange } = mount();
    fireEvent.change(screen.getByLabelText("Layout JSON file"), { target: { files: [layoutFile("{not json")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("That file is not valid JSON.");
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it("does nothing when the file dialog is cancelled", () => {
    const { onLayoutChange } = mount();
    fireEvent.change(screen.getByLabelText("Layout JSON file"), { target: { files: [] } });
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it("shows stock vs custom state and removes a custom layout", async () => {
    const { onLayoutChange, rerender } = mount();
    expect(screen.getByText("Stock layout")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove the custom layout" })).not.toBeInTheDocument();
    rerender(
      <InstagramExport pageId="p1" pageSlug="fest" schedule={schedule} background="" exportLogo="" appName="Fest" language="en"
        exportLayout={{ columns: 2 }} onBackgroundChange={vi.fn()} onLogoChange={vi.fn()} onLayoutChange={onLayoutChange} />,
    );
    expect(screen.getByText("Custom layout")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove the custom layout" }));
    expect(onLayoutChange).toHaveBeenCalledWith(undefined);
  });

  it("downloads the layout template named after the page", async () => {
    mount();
    const revokeObjectURL = vi.fn();
    URL.revokeObjectURL = revokeObjectURL;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const setDownload = vi.spyOn(HTMLAnchorElement.prototype, "download", "set");
    await userEvent.click(screen.getByRole("button", { name: "Download the layout template" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(setDownload).toHaveBeenCalledWith("fest-poster-layout.json");
    expect(revokeObjectURL).toHaveBeenCalled();
  });
});

describe("creating images", () => {
  it("only offers days that have sessions", () => {
    mount();
    expect(screen.getByRole("button", { name: "Friday" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Saturday" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sunday" })).not.toBeInTheDocument();
  });

  it("asks to open the preview first when there is no themed root", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Create images" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Open the page preview first");
    expect(renderDayPosters).not.toHaveBeenCalled();
  });

  it("disables creation when every day is deselected", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Friday" }));
    await userEvent.click(screen.getByRole("button", { name: "Saturday" }));
    expect(screen.getByRole("button", { name: "Create images" })).toBeDisabled();
  });

  it("reports a renderer failure and recovers", async () => {
    addPreviewRoot();
    renderDayPosters.mockRejectedValueOnce(new Error("canvas"));
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Create images" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't create the images");
    expect(screen.getByRole("button", { name: "Create images" })).toBeEnabled();
  });

  it("passes the page context to the renderer and shows the results", async () => {
    addPreviewRoot();
    renderDayPosters.mockResolvedValue([poster("fri", "FRIDAY"), poster("sat", "SATURDAY")]);
    mount({ background: "https://img.test/bg.png", logo: "https://img.test/logo.png" });
    await userEvent.click(screen.getByRole("button", { name: "Create images" }));
    expect(await screen.findByAltText("FRIDAY image")).toBeInTheDocument();
    const call = renderDayPosters.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(call).toMatchObject({ dayIds: ["fri", "sat"], format: "post", eyebrow: "Fest", language: "en", sources: { logo: "https://img.test/logo.png", background: "https://img.test/bg.png" } });
  });

  it("downloads one image, all of them (paced), and can clear them", async () => {
    addPreviewRoot();
    renderDayPosters.mockResolvedValue([poster("fri", "FRIDAY"), poster("sat", "SATURDAY")]);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Create images" }));
    await screen.findByAltText("FRIDAY image");

    await userEvent.click(screen.getByRole("button", { name: "Download FRIDAY" }));
    expect(click).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    click.mockClear();
    const all = screen.getByRole("button", { name: "Download all" });
    await act(async () => { fireEvent.click(all); await vi.advanceTimersByTimeAsync(800); });
    expect(click).toHaveBeenCalledTimes(2);
    vi.useRealTimers();

    await userEvent.click(screen.getByRole("button", { name: "Clear images" }));
    expect(screen.queryByAltText("FRIDAY image")).not.toBeInTheDocument();
  });

  it("offers Share only where the device can share files, and tolerates a dismissed sheet", async () => {
    addPreviewRoot();
    renderDayPosters.mockResolvedValue([poster("fri", "FRIDAY")]);
    const share = vi.fn().mockRejectedValueOnce(new Error("AbortError"));
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    try {
      mount();
      await userEvent.click(screen.getByRole("button", { name: "Create images" }));
      await userEvent.click(await screen.findByRole("button", { name: "Share FRIDAY" }));
      expect(share).toHaveBeenCalledTimes(1);
      const arg = share.mock.calls[0]?.[0] as { files: File[]; title: string };
      expect(arg.title).toBe("FRIDAY");
      expect(arg.files[0]?.name).toBe("fest-friday-post.png");
    } finally {
      delete (navigator as { canShare?: unknown }).canShare;
      delete (navigator as { share?: unknown }).share;
    }
  });

  it("hides Share when the browser cannot share files", async () => {
    addPreviewRoot();
    renderDayPosters.mockResolvedValue([poster("fri", "FRIDAY")]);
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Create images" }));
    await screen.findByAltText("FRIDAY image");
    expect(screen.queryByRole("button", { name: /^Share / })).not.toBeInTheDocument();
  });

  it("discards stale images when a setting they were made with changes", async () => {
    addPreviewRoot();
    renderDayPosters.mockResolvedValue([poster("fri", "FRIDAY")]);
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Create images" }));
    await screen.findByAltText("FRIDAY image");
    await userEvent.click(screen.getByRole("radio", { name: "Story 1080×1920" }));
    expect(screen.queryByAltText("FRIDAY image")).not.toBeInTheDocument();
  });
});

describe("assets", () => {
  it("forwards background and logo uploads", async () => {
    const { onBackgroundChange, onLogoChange } = mount();
    await userEvent.click(screen.getByRole("button", { name: "upload Background" }));
    await userEvent.click(screen.getByRole("button", { name: "upload Logo" }));
    expect(onBackgroundChange).toHaveBeenCalledWith("https://img.test/Background.png");
    expect(onLogoChange).toHaveBeenCalledWith("https://img.test/Logo.png");
  });
});

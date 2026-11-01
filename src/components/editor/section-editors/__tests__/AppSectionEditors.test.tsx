import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PageMenuEditor from "../PageMenuEditor";
import ScheduleEditor from "../ScheduleEditor";
import TeamsEditor from "../TeamsEditor";
import { PAGE_MENU_TOP } from "@/components/public/navigation/build-nav-items";
import { useUIStore } from "@/store/ui-store";

afterEach(() => {
  useUIStore.setState({ activeTab: "content" });
});

describe("PageMenuEditor", () => {
  const sections = [
    { id: "p-workshops", label: "Workshops", navigation_mode: "page", page_slug: "workshops" },
    { id: "p-parties", label: "<p>Parties</p>", navigation_mode: "page", page_slug: "parties" },
    { id: "p-hidden", label: "Hidden page", navigation_mode: "page", page_slug: "hidden", show: false },
    { id: "p-noslug", label: "No URL page", navigation_mode: "page" },
    { id: "s-anchor", label: "Anchor section", navigation_mode: "scroll", page_slug: "anchor" },
  ];

  it("defaults to the current page's sub-pages with the theme button look", () => {
    render(<PageMenuEditor sectionId="m" content={{}} onContentChange={vi.fn()} sections={sections} />);
    expect(screen.getByRole("combobox")).toHaveTextContent("This page's sub-pages");
    expect(screen.getByRole("radio", { name: "Theme" })).toBeChecked();
  });

  it("lists this page, the top level and only visible pages that have their own URL", async () => {
    const user = userEvent.setup();
    render(<PageMenuEditor sectionId="m" content={{}} onContentChange={vi.fn()} sections={sections} />);
    await user.click(screen.getByRole("combobox"));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).toEqual([
      "This page's sub-pages",
      "Top-level pages",
      "Sub-pages of Workshops",
      "Sub-pages of Parties",
    ]);
  });

  it("writes the chosen page id as the source, the top-level sentinel, and an empty source for this page", async () => {
    const user = userEvent.setup();
    const onContentChange = vi.fn();
    const { rerender } = render(
      <PageMenuEditor sectionId="m" content={{}} onContentChange={onContentChange} sections={sections} />,
    );
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Sub-pages of Workshops" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ source: "p-workshops" });

    rerender(<PageMenuEditor sectionId="m" content={{ source: "p-workshops" }} onContentChange={onContentChange} sections={sections} />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Sub-pages of Workshops");
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Top-level pages" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ source: PAGE_MENU_TOP });

    rerender(<PageMenuEditor sectionId="m" content={{ source: PAGE_MENU_TOP }} onContentChange={onContentChange} sections={sections} />);
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "This page's sub-pages" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ source: "" });
  });

  it("writes the button look chosen in the segmented control", async () => {
    const user = userEvent.setup();
    const onContentChange = vi.fn();
    const { rerender } = render(
      <PageMenuEditor sectionId="m" content={{}} onContentChange={onContentChange} sections={sections} />,
    );
    await user.click(screen.getByRole("radio", { name: "Glass" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ menu_style: "glass" });

    rerender(<PageMenuEditor sectionId="m" content={{ menu_style: "glass" }} onContentChange={onContentChange} sections={sections} />);
    expect(screen.getByRole("radio", { name: "Glass" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Outline" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ menu_style: "outline" });
  });

  it("treats an unknown stored button look as the theme look", () => {
    render(<PageMenuEditor sectionId="m" content={{ menu_style: "neon" }} onContentChange={vi.fn()} sections={sections} />);
    expect(screen.getByRole("radio", { name: "Theme" })).toBeChecked();
  });

  it("works without any sections (only the two fixed choices)", async () => {
    const user = userEvent.setup();
    render(<PageMenuEditor sectionId="m" content={{}} onContentChange={vi.fn()} />);
    await user.click(screen.getByRole("combobox"));
    expect(await screen.findAllByRole("option")).toHaveLength(2);
  });
});

describe("ScheduleEditor", () => {
  it("summarises what the schedule holds", () => {
    render(
      <ScheduleEditor
        sectionId="s"
        content={{
          days: [{ id: "sat", label: "Saturday" }, { id: "sun", label: "Sunday" }],
          rooms: [{ id: "r1", name: "Room 1" }],
          sessions: [{ id: "a" }, { id: "b" }, { id: "c" }],
        }}
        onContentChange={vi.fn()}
      />,
    );
    expect(screen.getByText("2 days · 1 rooms · 3 sessions")).toBeInTheDocument();
  });

  it("shows zero counts for an empty section and never edits content", () => {
    const onContentChange = vi.fn();
    render(<ScheduleEditor sectionId="s" content={{}} onContentChange={onContentChange} />);
    expect(screen.getByText("0 days · 0 rooms · 0 sessions")).toBeInTheDocument();
    expect(onContentChange).not.toHaveBeenCalled();
  });

  it("opens the Schedule tab", async () => {
    const user = userEvent.setup();
    render(<ScheduleEditor sectionId="s" content={{}} onContentChange={vi.fn()} />);
    expect(useUIStore.getState().activeTab).toBe("content");
    await user.click(screen.getByRole("button", { name: "Open Schedule tab" }));
    expect(useUIStore.getState().activeTab).toBe("schedule");
  });
});

describe("TeamsEditor", () => {
  it("lists each team's sessions by default and writes the toggle", async () => {
    const user = userEvent.setup();
    const onContentChange = vi.fn();
    const { rerender } = render(<TeamsEditor sectionId="t" content={{}} onContentChange={onContentChange} />);
    const toggle = screen.getByRole("switch", { name: "List each team's sessions" });
    expect(toggle).toBeChecked();

    await user.click(toggle);
    expect(onContentChange).toHaveBeenLastCalledWith({ show_sessions: false });

    rerender(<TeamsEditor sectionId="t" content={{ show_sessions: false }} onContentChange={onContentChange} />);
    expect(screen.getByRole("switch", { name: "List each team's sessions" })).not.toBeChecked();
    await user.click(screen.getByRole("switch", { name: "List each team's sessions" }));
    expect(onContentChange).toHaveBeenLastCalledWith({ show_sessions: true });
  });

  it("opens the Schedule tab", async () => {
    const user = userEvent.setup();
    render(<TeamsEditor sectionId="t" content={{}} onContentChange={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Open Schedule tab" }));
    expect(useUIStore.getState().activeTab).toBe("schedule");
  });
});

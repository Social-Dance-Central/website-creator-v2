import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NavigationModeSelector } from "../NavigationModeSelector";
import type { Section } from "@/types";

function makeSection(overrides: Partial<Section> = {}): Section {
  return {
    id: "s1",
    type: "about",
    label: "About Us",
    show: true,
    sort_order: 0,
    layout: "card",
    content: {},
    navigation_mode: "menu",
    ...overrides,
  } as Section;
}

function setup(section: Section, allSections: Section[] = [section]) {
  const onUpdate = vi.fn();
  render(
    <NavigationModeSelector
      section={section}
      allSections={allSections}
      onUpdate={onUpdate}
    />,
  );
  return { onUpdate };
}

// The navigation mode select is always the first combobox rendered.
function getNavSelect() {
  return screen.getAllByRole("combobox")[0]!;
}

describe("NavigationModeSelector", () => {
  describe("rendering", () => {
    it("shows the Navigation label", () => {
      setup(makeSection());
      expect(screen.getByText("Navigation")).toBeInTheDocument();
    });

    it("defaults to Menu Item when no navigation_mode is set", () => {
      const section = makeSection({ navigation_mode: undefined });
      setup(section);
      expect(screen.getByText("Menu Item")).toBeInTheDocument();
    });

    it("shows Submenu when navigation_mode is submenu", () => {
      const section = makeSection({ navigation_mode: "submenu" });
      setup(section, [section]);
      expect(screen.getByText("Submenu")).toBeInTheDocument();
    });

    it("shows Separate Page when navigation_mode is page", () => {
      const section = makeSection({ navigation_mode: "page" });
      setup(section, [section]);
      expect(screen.getByText("Separate Page")).toBeInTheDocument();
    });

    it("shows Hidden when navigation_mode is hidden", () => {
      const section = makeSection({ navigation_mode: "hidden" });
      setup(section, [section]);
      expect(screen.getByText("Hidden")).toBeInTheDocument();
    });
  });

  describe("page mode extras", () => {
    it("shows Page URL Slug input when mode is page", () => {
      const section = makeSection({ navigation_mode: "page", page_slug: "my-page" });
      setup(section, [section]);
      expect(screen.getByText("Page URL slug")).toBeInTheDocument();
      expect(screen.getByDisplayValue("my-page")).toBeInTheDocument();
    });

    it("shows reserved slug validation error when page_slug is a reserved word", async () => {
      // System routes remain reserved; blog is the editable article index.
      // The error is driven by a useEffect on `value`; use waitFor so it runs.
      const reservedSection = makeSection({ navigation_mode: "page", page_slug: "edit" });
      render(
        <NavigationModeSelector
          section={reservedSection}
          allSections={[reservedSection]}
          onUpdate={vi.fn()}
        />,
      );
      await waitFor(() => {
        expect(screen.getByText(/reserved for system use/i)).toBeInTheDocument();
      });
    });

    it("allows blog as an editable page URL", () => {
      const section = makeSection({ navigation_mode: "page", page_slug: "blog" });
      setup(section, [section]);
      expect(screen.getByDisplayValue("blog")).toBeInTheDocument();
      expect(screen.queryByText(/reserved for system use/i)).not.toBeInTheDocument();
    });

    it("shows Nest Under selector when mode is page and there are other sections", () => {
      const section = makeSection({ navigation_mode: "page" });
      const other = makeSection({ id: "s2", label: "Contact", navigation_mode: "menu" });
      setup(section, [section, other]);
      expect(screen.getByText("Nest under (optional)")).toBeInTheDocument();
    });
  });

  describe("submenu mode extras", () => {
    it("shows Parent Section selector when mode is submenu", () => {
      const section = makeSection({ navigation_mode: "submenu" });
      const parent = makeSection({ id: "s2", label: "Events", navigation_mode: "menu" });
      setup(section, [section, parent]);
      expect(screen.getByText("Parent section")).toBeInTheDocument();
    });
  });

  describe("hidden mode extras", () => {
    it("shows Display Location selector when mode is hidden", () => {
      const section = makeSection({ navigation_mode: "hidden" });
      setup(section, [section]);
      expect(screen.getByText("Display location")).toBeInTheDocument();
    });

    it("shows Page URL Slug for hidden+page location", () => {
      const section = makeSection({
        navigation_mode: "hidden",
        hidden_location: "page",
        page_slug: "secret-page",
      });
      setup(section, [section]);
      expect(screen.getByDisplayValue("secret-page")).toBeInTheDocument();
    });

    it("shows Parent Page selector for hidden+parent location", () => {
      const parentSection = makeSection({
        id: "s2",
        label: "Events",
        navigation_mode: "page",
        page_slug: "events",
      });
      const section = makeSection({
        navigation_mode: "hidden",
        hidden_location: "parent",
      });
      setup(section, [section, parentSection]);
      expect(screen.getByText("Parent page")).toBeInTheDocument();
    });
  });

  describe("mode change callback", () => {
    it("calls onUpdate when switching from submenu to menu", async () => {
      const user = userEvent.setup();
      const section = makeSection({ navigation_mode: "submenu", parent_section_id: "s2" });
      const { onUpdate } = setup(section, [section]);
      await user.click(getNavSelect());
      const menuOption = await screen.findByRole("option", { name: /Menu Item/i });
      await user.click(menuOption);
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          navigation_mode: "menu",
          parent_section_id: undefined,
        }),
      );
    });

    it("calls onUpdate when switching from page mode to menu", async () => {
      const user = userEvent.setup();
      const section = makeSection({ navigation_mode: "page", page_slug: "old-slug" });
      const { onUpdate } = setup(section, [section]);
      await user.click(getNavSelect());
      const menuOption = await screen.findByRole("option", { name: /Menu Item/i });
      await user.click(menuOption);
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          navigation_mode: "menu",
          page_slug: undefined,
        }),
      );
    });

    it("calls onUpdate with hidden mode when Hidden is selected", async () => {
      const user = userEvent.setup();
      const section = makeSection({ navigation_mode: "menu" });
      const { onUpdate } = setup(section, [section]);
      await user.click(getNavSelect());
      const hiddenOption = await screen.findByRole("option", { name: /Hidden/i });
      await user.click(hiddenOption);
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ navigation_mode: "hidden" }),
      );
    });
  });

  describe("slug input sanitization", () => {
    it("sanitizes uppercase and spaces to lowercase-dashes when typing", async () => {
      const user = userEvent.setup();
      const section = makeSection({ navigation_mode: "page", page_slug: "" });
      const { onUpdate } = setup(section, [section]);
      const slugInput = screen.getByPlaceholderText("page-url");
      await user.type(slugInput, "A");
      // Each character triggers onChange with sanitized value
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ page_slug: "a" }),
      );
    });
  });
});

describe("NavigationModeSelector — page URL rules (same as the DB trigger)", () => {
  it("allows an empty slug and shows the draft hint instead of an error", () => {
    setup(makeSection({ navigation_mode: "page", page_slug: "" }));
    expect(screen.getByText(/no url yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/reserved|hyphens|already used/i)).not.toBeInTheDocument();
  });

  it("explains the format for double or edge hyphens", () => {
    setup(makeSection({ navigation_mode: "page", page_slug: "a--b" }));
    expect(screen.getByText(/single hyphens/i)).toBeInTheDocument();
  });

  it("flags a slug already used by another route-owning section (not only page nodes)", () => {
    const section = makeSection({ navigation_mode: "page", page_slug: "events" });
    const legacy = makeSection({
      id: "legacy",
      type: "countdown",
      navigation_mode: "hidden",
      hidden_location: "page",
      page_slug: "events",
    });
    setup(section, [section, legacy]);
    expect(screen.getByText(/already used by another page/i)).toBeInTheDocument();
  });

  it("normalises the slug on blur", async () => {
    const user = userEvent.setup();
    const { onUpdate } = setup(makeSection({ navigation_mode: "page", page_slug: "a--b-" }));
    const input = screen.getByDisplayValue("a--b-");
    await user.click(input);
    await user.tab();
    expect(onUpdate).toHaveBeenCalledWith({ page_slug: "a-b" });
  });

  it("never blanks a typed slug on blur; the format error stays instead", async () => {
    const user = userEvent.setup();
    const { onUpdate } = setup(makeSection({ navigation_mode: "page", page_slug: "-" }));
    await user.click(screen.getByDisplayValue("-"));
    await user.tab();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText(/single hyphens/i)).toBeInTheDocument();
  });

  it("offers a draft page (no URL yet) as a hidden-content parent", () => {
    const section = makeSection({ navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "contest" });
    const contest = makeSection({ id: "contest", type: "metadata", label: "Contest", navigation_mode: "hidden", hidden_location: "page", page_slug: "" });
    setup(section, [section, contest]);
    expect(screen.getByText(/Contest/)).toBeInTheDocument();
  });
});

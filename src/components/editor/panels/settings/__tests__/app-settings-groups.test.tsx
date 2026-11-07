/**
 * SettingsPanel app-mode groups ("App layout" / "App install").
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettingsPanel } from "../../SettingsPanel";
import type { Page } from "@/types";

vi.mock("../../LanguageEditor", () => ({ LanguageEditor: () => <div /> }));
vi.mock("../../LanguageSwitcherAppearance", () => ({ LanguageSwitcherAppearance: () => <div /> }));
vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label, onChange }: { label: string; onChange: (url: string) => void }) => (
    <button type="button" onClick={() => { onChange("https://cdn.example/icon.png"); }}>{label}</button>
  ),
}));

const makePage = (overrides: Partial<Page> = {}) =>
  ({ id: "page-1", owner_id: "o", title: "Bachata Beyond 2026", sections: [], ...overrides }) as unknown as Page;

describe("SettingsPanel — app groups", () => {
  beforeEach(() => {
    try { localStorage.clear(); } catch { /* unavailable */ }
  });

  it("hides the app groups for regular websites", () => {
    render(<SettingsPanel page={makePage()} updatePage={vi.fn()} />);
    expect(screen.queryByText("App layout")).not.toBeInTheDocument();
    expect(screen.queryByText("App install")).not.toBeInTheDocument();
  });

  it("shows both groups with their current values in app mode", () => {
    render(<SettingsPanel page={makePage({ app_mode: true, app_home_layout: "overlay", app_menu_style: "glass" })} updatePage={vi.fn()} />);
    expect(screen.getByText("App layout")).toBeInTheDocument();
    expect(screen.getByText("Overlay · Glass")).toBeInTheDocument();
    expect(screen.getByText("App install")).toBeInTheDocument();
    expect(screen.getByText("No icon yet")).toBeInTheDocument();
  });

  it("writes the layout options", async () => {
    const user = userEvent.setup();
    const updatePage = vi.fn();
    render(<SettingsPanel page={makePage({ app_mode: true })} updatePage={updatePage} />);
    await user.click(screen.getByText("App layout"));
    await user.click(screen.getByRole("radio", { name: "Overlay" }));
    expect(updatePage).toHaveBeenCalledWith({ app_home_layout: "overlay" });
    await user.click(screen.getByRole("radio", { name: "Outline" }));
    expect(updatePage).toHaveBeenCalledWith({ app_menu_style: "outline" });
    await user.click(screen.getByRole("radio", { name: "Top-level only" }));
    expect(updatePage).toHaveBeenCalledWith({ app_menu_depth: "top" });
    await user.click(screen.getByRole("radio", { name: "Menu bar" }));
    expect(updatePage).toHaveBeenCalledWith({ app_header_style: "site" });
    await user.click(screen.getByRole("radio", { name: "“Contact” label" }));
    expect(updatePage).toHaveBeenCalledWith({ app_footer_links: "contact" });
    await user.click(screen.getByRole("radio", { name: "Full" }));
    expect(updatePage).toHaveBeenCalledWith({ app_footer_style: "full" });
  });

  it("offers the contact button look only with the compact footer", async () => {
    const user = userEvent.setup();
    render(<SettingsPanel page={makePage({ app_mode: true, app_footer_style: "full" })} updatePage={vi.fn()} />);
    await user.click(screen.getByText("App layout"));
    expect(screen.getByRole("radio", { name: "Full" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "“Contact” label" })).not.toBeInTheDocument();
  });

  it("writes the install fields", async () => {
    const user = userEvent.setup();
    const updatePage = vi.fn();
    render(<SettingsPanel page={makePage({ app_mode: true })} updatePage={updatePage} />);
    await user.click(screen.getByText("App install"));
    await user.type(screen.getByLabelText("Home-screen name"), "B");
    expect(updatePage).toHaveBeenCalledWith({ app_short_name: "B" });
    await user.click(screen.getByRole("button", { name: /App icon/ }));
    expect(updatePage).toHaveBeenCalledWith({ app_icon: "https://cdn.example/icon.png" });
  });

  it("names the staff app only with the QR code wristbands plugin on", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<SettingsPanel page={makePage({ app_mode: true })} updatePage={vi.fn()} />);
    await user.click(screen.getByText("App install"));
    expect(screen.queryByLabelText("Staff app name")).not.toBeInTheDocument();
    unmount();

    const updatePage = vi.fn();
    // The group stays open from above (its open state outlives the render).
    render(<SettingsPanel page={makePage({ app_mode: true, app_wristbands: true, app_short_name: "BB" })} updatePage={updatePage} />);
    const field = screen.getByLabelText("Staff app name");
    expect(field).toHaveAttribute("placeholder", "BB Staff");
    await user.type(field, "B");
    expect(updatePage).toHaveBeenCalledWith({ app_manage_name: "B" });
  });
});

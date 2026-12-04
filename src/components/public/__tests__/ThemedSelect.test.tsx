/**
 * ThemedSelect: the public dropdown the page draws itself, so it looks the same in
 * every browser (a native <select>'s open list was light on a dark site in Firefox).
 */
import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemedSelect } from "../ThemedSelect";
import { chooseThemedOption } from "@/test/themed-select";

const ROLES = [
  { value: "leader", label: "Leader" },
  { value: "follower", label: "Follower" },
  { value: "both", label: "RoleRotation", disabled: true },
];

function Harness({ onChange = vi.fn(), initial = "" }: { onChange?: (v: string) => void; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <div data-theme-root data-testid="root">
      <label htmlFor="role">Rol de baile</label>
      <ThemedSelect id="role" value={value} placeholder="Elige…" options={ROLES} invalid={value === ""}
        onChange={(v) => { setValue(v); onChange(v); }} />
    </div>
  );
}

describe("ThemedSelect", () => {
  it("is named by its label, shows the placeholder and opens a themed listbox inside the theme root", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("combobox", { name: "Rol de baile" });
    expect(trigger).toHaveTextContent("Elige…");
    expect(trigger).toHaveAttribute("aria-invalid", "true");
    await user.click(trigger);
    const listbox = await screen.findByRole("listbox");
    // Portalled into the themed root (theme variables + fonts), never document.body.
    expect(screen.getByTestId("root")).toContainElement(listbox);
    // It wears the colours where the field sits (--ts-bg/--ts-fg, read on open), the theme's
    // card colour only as a fallback (it was green on BRRAVE's red ticket section).
    const popup = listbox.closest<HTMLElement>('[data-slot="select-content"]');
    expect(popup?.className).toContain("bg-[var(--ts-bg,var(--card))]");
    expect(popup?.style.getPropertyValue("--ts-fg")).not.toBe("");
    expect(within(listbox).getAllByRole("option").map((o) => o.textContent)).toEqual(["Leader", "Follower", "RoleRotation"]);
  });

  it("reports the chosen value and shows its label", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const trigger = screen.getByRole("combobox", { name: "Rol de baile" });
    await chooseThemedOption(user, trigger, "Follower");
    expect(onChange).toHaveBeenCalledWith("follower");
    expect(trigger).toHaveTextContent("Follower");
    expect(trigger).not.toHaveAttribute("aria-invalid");
  });

  it("shows an initial value's label and keeps disabled options unselectable", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness initial="leader" onChange={onChange} />);
    const trigger = screen.getByRole("combobox", { name: "Rol de baile" });
    expect(trigger).toHaveTextContent("Leader");
    await user.click(trigger);
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: "RoleRotation" });
    expect(option).toHaveAttribute("aria-disabled", "true");
  });

  it("treats \"\" as a real choice when an option offers it (\"No team\")", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function Teams() {
      const [team, setTeam] = useState("piroufae");
      return (
        <ThemedSelect aria-label="Team" value={team} onChange={(v) => { setTeam(v); onChange(v); }}
          options={[{ value: "", label: "No team" }, { value: "piroufae", label: "Piroufae" }]} />
      );
    }
    render(<Teams />);
    const trigger = screen.getByRole("combobox", { name: "Team" });
    expect(trigger).toHaveTextContent("Piroufae");
    await chooseThemedOption(user, trigger, "No team");
    expect(onChange).toHaveBeenCalledWith("");
    expect(trigger).toHaveTextContent("No team");
  });
});

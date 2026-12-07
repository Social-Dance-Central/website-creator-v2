/**
 * FloatingCtaIconSwitch: the switch that shows a floating button as its link's network
 * icon. Its helper line tells the editor what the switch does with the current link, since
 * a link that is not a network leaves the button unchanged.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FloatingCtaIconSwitch } from "../FloatingCtaIconSwitch";
import { SOCIAL_PLATFORM_NAMES } from "@/lib/public/social-platform";

const SWITCH = "Show as a social network icon";

function renderSwitch(props: { checked: boolean; type?: string; target?: string }) {
  const onChange = vi.fn();
  render(
    <FloatingCtaIconSwitch checked={props.checked} onChange={onChange} type={props.type} target={props.target} />,
  );
  return { onChange, toggle: screen.getByRole("switch", { name: SWITCH }) };
}

describe("FloatingCtaIconSwitch", () => {
  it("explains the option while it is off", () => {
    const { toggle } = renderSwitch({ checked: false, type: "whatsapp", target: "+34 600 000 000" });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/A round button with the icon of the network the link goes to/);
  });

  it.each([
    ["whatsapp", "+34 600 000 000", "WhatsApp"],
    ["url", "https://instagram.com/aurorafest", "Instagram"],
    ["url", "https://t.me/aurorafest", "Telegram"],
    ["url", "mailto:hola@example.com", "Email"],
  ])("names the network a %s link to %s leads to when on", (type, target, network) => {
    const { toggle } = renderSwitch({ checked: true, type, target });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription(`Shows the ${network} icon. Screen readers read the label.`);
  });

  it.each([
    ["url", "https://example.com/tickets"],
    ["scroll-to-section", "section-1"],
    ["url", ""],
    [undefined, undefined],
  ])("says the button keeps its label when a %s link to %s is not a network", (type, target) => {
    const { toggle } = renderSwitch({ checked: true, type, target });
    expect(toggle).toHaveAccessibleDescription(/does not go to a social network, so the button keeps its label/);
  });

  it("lists every network the detection knows when the link is not one", () => {
    const { toggle } = renderSwitch({ checked: true, type: "url", target: "https://example.com/tickets" });
    const names = Object.values(SOCIAL_PLATFORM_NAMES);
    expect(names.length).toBeGreaterThan(0);
    expect(toggle).toHaveAccessibleDescription(
      `This link does not go to a social network, so the button keeps its label. It works with: ${names.join(", ")}.`,
    );
  });

  it("reports the new state when toggled", async () => {
    const { onChange, toggle } = renderSwitch({ checked: false, type: "whatsapp", target: "+34 600 000 000" });
    await userEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true, expect.anything());
  });
});

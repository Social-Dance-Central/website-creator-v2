/**
 * Test helper for {@link ThemedSelect} (src/components/public/ThemedSelect.tsx): open
 * the dropdown by its trigger and pick an option by its visible label, the way a
 * visitor does. Replaces `fireEvent.change(select, …)` / `user.selectOptions` from
 * the native `<select>` days.
 */
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

export async function chooseThemedOption(user: Pick<UserEvent, "click">, trigger: HTMLElement, label: string | RegExp): Promise<void> {
  await user.click(trigger);
  const listbox = await screen.findByRole("listbox");
  await user.click(within(listbox).getByRole("option", { name: label }));
}

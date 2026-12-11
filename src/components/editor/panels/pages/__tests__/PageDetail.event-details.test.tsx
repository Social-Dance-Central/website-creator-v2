/**
 * PageDetail — "Event details": the page's one event, stored on the page node as
 * `content.event_*`.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PageDetail } from "../PageDetail";
import { activeUndoGesture } from "@/lib/editor/undo-gesture";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { Page, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

const node = (content: Record<string, unknown>) =>
  ({
    id: "spring",
    type: "metadata",
    label: "Spring Social",
    show: true,
    sort_order: 0,
    layout: "card",
    navigation_mode: "page",
    page_slug: "spring",
    background_type: "default",
    content,
  }) as unknown as Section;

function renderDetail(n: Section) {
  const page = { id: "p1", owner_id: "o", title: "Site", sections: [n] } as unknown as Page;
  const updateSection = vi.fn();
  const store = {
    getState: () => ({ updateSection, updateSectionContent: vi.fn(), updatePage: vi.fn(), deletePageNode: vi.fn() }),
  } as unknown as EditorStoreApi;
  render(
    <EditorLanguageProvider defaultLanguage="en">
      <PageDetail node={n} page={page} allNodes={[n]} attachedContent={[]} storeApi={store} onBack={vi.fn()} onDuplicate={vi.fn()} />
    </EditorLanguageProvider>,
  );
  return { updateSection };
}

describe("PageDetail — Event details", () => {
  it("says what is missing until the event can be published", async () => {
    const user = userEvent.setup();
    renderDetail(node({ event_enabled: true }));
    expect(screen.getByText("Incomplete")).toBeInTheDocument();
    await user.click(screen.getByText("Event details"));
    expect(await screen.findByText("Still missing: Start date, Street or city")).toBeInTheDocument();
  });

  it("writes a field to the page node, keeping the others", async () => {
    const user = userEvent.setup();
    const content = { event_enabled: true, event_start_date: "2027-03-05", event_street: "Calle Ejemplo 1" };
    const { updateSection } = renderDetail(node(content));
    await user.click(screen.getByText("Event details"));
    expect(screen.queryByText(/Still missing/)).toBeNull();
    await user.type(await screen.findByLabelText("City"), "M");
    expect(updateSection).toHaveBeenCalledWith("spring", { content: { ...content, event_city: "M" } });
  });

  it("groups the typing of one field into one undo step", async () => {
    const user = userEvent.setup();
    const { updateSection } = renderDetail(node({ event_enabled: true }));
    const steps: unknown[] = [];
    updateSection.mockImplementation(() => { steps.push(activeUndoGesture()); });
    await user.click(screen.getByText("Event details"));
    await user.type(await screen.findByLabelText("City"), "Ma");
    await user.type(screen.getByLabelText("Country"), "E");
    expect(steps).toHaveLength(3);
    expect(steps[0]).not.toBeNull();
    expect(steps[1]).toBe(steps[0]);
    expect(steps[2]).not.toBe(steps[0]);
  });

  it("flags a price it cannot read", async () => {
    const user = userEvent.setup();
    renderDetail(node({ event_enabled: true, event_price: "from 25" }));
    await user.click(screen.getByText("Event details"));
    expect(await screen.findByText("Enter a number, for example 25 or 12.50")).toBeInTheDocument();
  });
});

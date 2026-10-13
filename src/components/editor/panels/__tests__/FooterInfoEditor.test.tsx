/**
 * FooterInfoEditor tests.
 *
 * Needs EditorLanguageProvider wrapper (component calls useEditorLanguage()).
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FooterInfoEditor } from "../FooterInfoEditor";
import { EditorLanguageProvider } from "@/contexts/EditorLanguageContext";
import type { OpeningHoursRow, Page } from "@/types";

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function renderEditor(page: Page = makePage(), updatePage = vi.fn()) {
  render(
    <EditorLanguageProvider defaultLanguage="en">
      <FooterInfoEditor page={page} updatePage={updatePage} />
    </EditorLanguageProvider>,
  );
  return { updatePage };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("FooterInfoEditor", () => {
  describe("labels", () => {
    it("renders the Footer Information heading", () => {
      renderEditor();
      expect(screen.getByText("Footer Information")).toBeInTheDocument();
    });

    it("renders Business Name label", () => {
      renderEditor();
      expect(screen.getByLabelText("Business name")).toBeInTheDocument();
    });

    it("renders Description label", () => {
      renderEditor();
      expect(screen.getByLabelText("Description")).toBeInTheDocument();
    });

    it("renders Street address label", () => {
      renderEditor();
      expect(screen.getByLabelText("Street address")).toBeInTheDocument();
    });

    it("renders Email label", () => {
      renderEditor();
      expect(screen.getByLabelText("Email")).toBeInTheDocument();
    });

    it("renders Phone label", () => {
      renderEditor();
      expect(screen.getByLabelText("Phone")).toBeInTheDocument();
    });

    it("renders Website label", () => {
      renderEditor();
      expect(screen.getByLabelText("Website")).toBeInTheDocument();
    });
  });

  describe("existing values", () => {
    it("shows existing business_address value", () => {
      renderEditor(makePage({ business_address: "123 Dance St" }));
      expect(screen.getByDisplayValue("123 Dance St")).toBeInTheDocument();
    });

    it("shows existing business_email value", () => {
      renderEditor(makePage({ business_email: "info@dance.com" }));
      expect(screen.getByDisplayValue("info@dance.com")).toBeInTheDocument();
    });

    it("shows existing business_phone value", () => {
      renderEditor(makePage({ business_phone: "+1 555 000 1234" }));
      expect(screen.getByDisplayValue("+1 555 000 1234")).toBeInTheDocument();
    });

    it("shows existing business_website value", () => {
      renderEditor(makePage({ business_website: "https://dance.example.com" }));
      expect(screen.getByDisplayValue("https://dance.example.com")).toBeInTheDocument();
    });
  });

  describe("updatePage callbacks", () => {
    it("calls updatePage with business_address when address input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Street address"), "5 Salsa Ave");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_address: expect.stringContaining("5") }),
      );
    });

    it("calls updatePage with business_email when email input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Email"), "a@b.com");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_email: expect.stringContaining("a") }),
      );
    });

    it("calls updatePage with business_phone when phone input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Phone"), "123");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_phone: expect.stringContaining("1") }),
      );
    });

    it("calls updatePage with business_website when website input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Website"), "https://x.com");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_website: expect.stringContaining("h") }),
      );
    });

    it("calls updatePage with business_name (via translation) when name input changes", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("Business name"), "Tango Club");
      // In default language mode, updatePage is called with the field directly
      expect(updatePage).toHaveBeenCalled();
    });

    it("calls updatePage with a structured address part", async () => {
      const user = userEvent.setup();
      const { updatePage } = renderEditor();
      await user.type(screen.getByLabelText("City"), "Madrid");
      expect(updatePage).toHaveBeenCalledWith(
        expect.objectContaining({ business_locality: expect.stringContaining("M") }),
      );
    });
  });

  describe("geo coordinates", () => {
    it("shows existing coordinates (string or number)", () => {
      renderEditor(makePage({ business_latitude: "38.8403", business_longitude: -0.1252 }));
      expect(screen.getByLabelText("Latitude")).toHaveValue("38.8403");
      expect(screen.getByLabelText("Longitude")).toHaveValue("-0.1252");
    });

    it("writes the raw text, and clears the field to undefined when emptied", () => {
      const { updatePage } = renderEditor(makePage({ business_latitude: "1" }));
      fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "38.8" } });
      expect(updatePage).toHaveBeenLastCalledWith({ business_latitude: "38.8" });
      fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "" } });
      expect(updatePage).toHaveBeenLastCalledWith({ business_latitude: undefined });
      fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-0.12" } });
      expect(updatePage).toHaveBeenLastCalledWith({ business_longitude: "-0.12" });
    });

    it("flags out-of-range or non-numeric values inline, and nothing for blank/valid ones", () => {
      renderEditor(makePage({ business_latitude: "95", business_longitude: "abc" }));
      expect(screen.getByText("Enter a number between -90 and 90")).toBeInTheDocument();
      expect(screen.getByText("Enter a number between -180 and 180")).toBeInTheDocument();
    });

    it("shows no error for valid or blank coordinates", () => {
      renderEditor(makePage({ business_latitude: "38.8403" }));
      expect(screen.queryByText(/Enter a number between/)).toBeNull();
    });
  });

  describe("opening hours", () => {
    const rows: OpeningHoursRow[] = [
      { id: "r1", days: ["Monday", "Tuesday"], opens: "09:00", closes: "13:00" },
      { id: "r2", days: ["Saturday"], opens: "10:00", closes: "14:00" },
    ];
    /** Apply the (live) updater the editor passed to updatePage to a page snapshot. */
    const applied = (updatePage: ReturnType<typeof vi.fn>, live: Partial<Page>) => {
      const arg = updatePage.mock.calls.at(-1)?.[0] as (p: Page) => Partial<Page>;
      expect(typeof arg).toBe("function");
      return arg(makePage(live));
    };

    it("shows an empty state when there are no rows", () => {
      renderEditor();
      expect(screen.getByText("Opening hours")).toBeInTheDocument();
      expect(screen.getByText("No opening hours added yet.")).toBeInTheDocument();
    });

    it("renders a row per entry with day toggles and time inputs", () => {
      renderEditor(makePage({ business_opening_hours: rows }));
      expect(screen.getAllByText(/^Hours \d$/)).toHaveLength(2); // one name per row
      const monday = screen.getAllByRole("button", { name: "Monday" })[0] as HTMLElement;
      expect(monday).toHaveAttribute("aria-pressed", "true");
      expect(screen.getAllByRole("button", { name: "Wednesday" })[0]).toHaveAttribute("aria-pressed", "false");
      expect(screen.getAllByRole("button", { name: "Saturday" })[1]).toHaveAttribute("aria-pressed", "true");
      expect(document.getElementById("business_hours_0_opens")).toHaveValue("09:00");
      expect(document.getElementById("business_hours_0_closes")).toHaveValue("13:00");
      expect(document.getElementById("business_hours_1_opens")).toHaveValue("10:00");
    });

    it("adds a row defaulting to Monday-Friday 09:00-18:00 via a live read-modify-write", () => {
      const { updatePage } = renderEditor(makePage({ business_opening_hours: rows }));
      fireEvent.click(screen.getByRole("button", { name: "Add hours" }));
      const next = applied(updatePage, { business_opening_hours: rows }).business_opening_hours ?? [];
      expect(next).toHaveLength(3);
      expect(next.slice(0, 2)).toEqual(rows);
      expect(next[2]).toMatchObject({
        days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        opens: "09:00",
        closes: "18:00",
      });
      expect(typeof next[2]?.id).toBe("string");
    });

    it("toggles a weekday on and off for only that row", () => {
      const { updatePage } = renderEditor(makePage({ business_opening_hours: rows }));
      fireEvent.click(screen.getAllByRole("button", { name: "Wednesday" })[0] as HTMLElement);
      expect(applied(updatePage, { business_opening_hours: rows }).business_opening_hours?.[0]?.days).toEqual([
        "Monday",
        "Tuesday",
        "Wednesday",
      ]);
      fireEvent.click(screen.getAllByRole("button", { name: "Monday" })[0] as HTMLElement);
      const after = applied(updatePage, { business_opening_hours: rows }).business_opening_hours;
      expect(after?.[0]?.days).toEqual(["Tuesday"]);
      expect(after?.[1]).toEqual(rows[1]);
    });

    it("edits opens / closes of the matching row only", () => {
      const { updatePage } = renderEditor(makePage({ business_opening_hours: rows }));
      fireEvent.change(document.getElementById("business_hours_1_opens") as HTMLElement, { target: { value: "11:30" } });
      let next = applied(updatePage, { business_opening_hours: rows }).business_opening_hours;
      expect(next?.[1]).toMatchObject({ opens: "11:30", closes: "14:00" });
      expect(next?.[0]).toEqual(rows[0]);
      fireEvent.change(document.getElementById("business_hours_0_closes") as HTMLElement, { target: { value: "14:15" } });
      next = applied(updatePage, { business_opening_hours: rows }).business_opening_hours;
      expect(next?.[0]).toMatchObject({ opens: "09:00", closes: "14:15" });
    });

    it("removes a row", () => {
      const { updatePage } = renderEditor(makePage({ business_opening_hours: rows }));
      fireEvent.click(screen.getByRole("button", { name: "Remove Hours 1" }));
      expect(applied(updatePage, { business_opening_hours: rows }).business_opening_hours).toEqual([rows[1]]);
    });

    it("groups each row's day toggles for assistive tech", () => {
      renderEditor(makePage({ business_opening_hours: rows }));
      const group = screen.getByRole("group", { name: "Hours 1 days" });
      expect(within(group).getAllByRole("button")).toHaveLength(7);
    });
  });

  describe("business type selector", () => {
    it("renders the business type field", () => {
      renderEditor();
      expect(screen.getByLabelText("Business type")).toBeInTheDocument();
    });
  });
});

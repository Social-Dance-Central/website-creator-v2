import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { TicketImport } from "../TicketImport";
import type { OrganizerApi, TicketImportReport, TicketImportRow } from "@/lib/public/organizer-api";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const report = (over: Partial<TicketImportReport> = {}): TicketImportReport => ({
  import_id: null, dry_run: true, rows: 3, people_created: 2, tickets_new: 3, tickets_grouped: 1, tickets_updated: 0, tickets_unchanged: 0,
  tickets_voided: 0, tickets_revived: 0, tickets_missing_now: 0, tickets_missing_total: 0, emails_changed: 0, bad_emails: 1,
  accounts_linked: 1, accounts_ambiguous: 0, skipped: 1, skipped_rows: [{ row: 3, reason: "duplicate_in_file", external_id: "TT-1" }], ...over,
});

function fakeApi() {
  const importTickets = vi.fn((_source: string, _rows: readonly TicketImportRow[], options: { dryRun?: boolean } = {}) =>
    Promise.resolve(report({ dry_run: Boolean(options.dryRun), import_id: options.dryRun ? null : "imp-1" })),
  );
  return { api: { importTickets } as unknown as OrganizerApi, importTickets };
}

const CSV = "Order ID;Ticket ID;Ticket type;First name;Last name;Email;Status\nO-1;TT-1;Full pass;Maria;Garcia;maria@x.test;Valid\nO-1;TT-2;Party;Maria;Garcia;maria@x.test;Valid\n;;;No;Id;;\nO-2;TT-1;Full pass;Dup;;;Refunded\n";

describe("TicketImport", () => {
  it("guesses the columns, checks with a dry run, then imports with the same settings", async () => {
    const { api, importTickets } = fakeApi();
    const user = userEvent.setup();
    render(<TicketImport api={api} />);
    expect(screen.queryByRole("button", { name: "Check" })).not.toBeInTheDocument();
    await user.upload(screen.getByLabelText("Ticket list file"), new File([CSV], "tt-export.csv", { type: "text/csv" }));

    const mapping = await screen.findByTestId("ticket-mapping");
    expect(within(mapping).getByRole("combobox", { name: "Ticket id" })).toHaveTextContent("Ticket ID");
    expect(within(mapping).getByRole("combobox", { name: "First name" })).toHaveTextContent("First name");
    expect(within(mapping).getByRole("combobox", { name: "Buyer email" })).toHaveTextContent("Not in the file");
    expect(screen.getByTestId("ticket-count")).toHaveTextContent("3 tickets in the file · 1 rows without a ticket id are left out");

    await user.click(screen.getByRole("switch", { name: "This is the full list for this platform" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => { expect(importTickets).toHaveBeenCalledTimes(1); });
    const [source, rows, options] = importTickets.mock.calls[0] ?? [];
    expect(source).toBe("tickettailor");
    expect(options).toEqual({ fileName: "tt-export.csv", complete: true, dryRun: true });
    expect(rows).toEqual([
      { external_id: "TT-1", holder_name: "Maria Garcia", holder_email: "maria@x.test", buyer_email: null, ticket_type: "Full pass", order_ref: "O-1", status: "valid" },
      { external_id: "TT-2", holder_name: "Maria Garcia", holder_email: "maria@x.test", buyer_email: null, ticket_type: "Party", order_ref: "O-1", status: "valid" },
      { external_id: "TT-1", holder_name: "Dup", holder_email: null, buyer_email: null, ticket_type: "Full pass", order_ref: "O-2", status: "void" },
    ]);

    const preview = await screen.findByTestId("ticket-preview");
    expect(preview).toHaveTextContent("New people2");
    expect(preview).toHaveTextContent("App accounts linked1");
    expect(preview).not.toHaveTextContent("Tickets updated");
    expect(preview).toHaveTextContent("Left out: TT-1 (duplicate in file)");

    await user.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => { expect(importTickets).toHaveBeenCalledTimes(2); });
    expect(importTickets.mock.calls[1]?.[2]).toEqual({ fileName: "tt-export.csv", complete: true, dryRun: false });
    expect(toast.success).toHaveBeenCalledWith("Imported 3 tickets.");
    expect(screen.queryByTestId("ticket-mapping")).not.toBeInTheDocument();
  });

  it("needs a name for another platform and a ticket id column", async () => {
    const { api } = fakeApi();
    const user = userEvent.setup();
    render(<TicketImport api={api} />);
    await user.click(screen.getByRole("combobox", { name: "Platform" }));
    await user.click(await screen.findByRole("option", { name: "Other platform" }));
    await user.upload(screen.getByLabelText("Ticket list file"), new File(["Name,Email\nAna,a@x.test\n"], "list.csv", { type: "text/csv" }));
    await screen.findByTestId("ticket-mapping");
    expect(screen.getByText("Choose the column with the ticket id.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();
  });
});

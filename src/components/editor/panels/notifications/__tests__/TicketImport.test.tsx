import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

// The shared drop box keeps the native input hidden; the visible box is a button.
const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;

const CSV = "Order ID;Ticket ID;Ticket type;First name;Last name;Email;Status\nO-1;TT-1;Full pass;Maria;Garcia;maria@x.test;Valid\nO-1;TT-2;Party;Maria;Garcia;maria@x.test;Valid\n;;;No;Id;;\nO-2;TT-1;Full pass;Dup;;;Refunded\n";

describe("TicketImport", () => {
  it("guesses the columns, checks with a dry run, then imports with the same settings", async () => {
    const { api, importTickets } = fakeApi();
    const user = userEvent.setup();
    render(<TicketImport api={api} />);
    expect(screen.queryByRole("button", { name: "Check" })).not.toBeInTheDocument();
    await user.upload(fileInput(), new File([CSV], "tt-export.csv", { type: "text/csv" }));

    const mapping = await screen.findByTestId("ticket-mapping");
    expect(within(mapping).getByRole("combobox", { name: "Ticket id" })).toHaveTextContent("Ticket ID");
    expect(within(mapping).getByRole("combobox", { name: "First name" })).toHaveTextContent("First name");
    expect(within(mapping).getByRole("combobox", { name: "Buyer email" })).toHaveTextContent("Not in the file");
    expect(screen.getByTestId("ticket-count")).toHaveTextContent("3 tickets in the file · 1 row without a ticket id is left out");

    await user.click(screen.getByRole("switch", { name: "This is the full list for this platform" }));
    await user.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => { expect(importTickets).toHaveBeenCalledTimes(1); });
    const [source, rows, options] = importTickets.mock.calls[0] ?? [];
    expect(source).toBe("tickettailor");
    expect(options).toEqual({ fileName: "tt-export.csv", complete: true, dryRun: true, group: false });
    const none = { holder_alias: null, buyer_name: null, buyer_email: null, instagram: null, team: null, dance_role: null };
    expect(rows).toEqual([
      { ...none, external_id: "TT-1", holder_name: "Maria Garcia", holder_email: "maria@x.test", ticket_type: "Full pass", pass_kind: "Full pass", order_ref: "O-1", status: "valid" },
      { ...none, external_id: "TT-2", holder_name: "Maria Garcia", holder_email: "maria@x.test", ticket_type: "Party", pass_kind: "Party pass", order_ref: "O-1", status: "valid" },
      { ...none, external_id: "TT-1", holder_name: "Dup", holder_email: null, ticket_type: "Full pass", pass_kind: "Full pass", order_ref: "O-2", status: "void" },
    ]);

    const preview = await screen.findByTestId("ticket-preview");
    expect(preview).toHaveTextContent("New people2");
    expect(preview).toHaveTextContent("App accounts linked1");
    expect(preview).not.toHaveTextContent("Tickets updated");
    expect(preview).toHaveTextContent("Left out: TT-1 (duplicate in file)");

    await user.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => { expect(importTickets).toHaveBeenCalledTimes(2); });
    expect(importTickets.mock.calls[1]?.[2]).toEqual({ fileName: "tt-export.csv", complete: true, dryRun: false, group: false });
    expect(toast.success).toHaveBeenCalledWith("Imported 3 tickets.");
    expect(screen.queryByTestId("ticket-mapping")).not.toBeInTheDocument();
  });

  it("needs a name for another platform and a ticket id column", async () => {
    const { api } = fakeApi();
    const user = userEvent.setup();
    render(<TicketImport api={api} />);
    await user.click(screen.getByRole("combobox", { name: "Platform" }));
    await user.click(await screen.findByRole("option", { name: "Other platform" }));
    await user.upload(fileInput(), new File(["Name,Email\nAna,a@x.test\n"], "list.csv", { type: "text/csv" }));
    await screen.findByTestId("ticket-mapping");
    expect(screen.getByText("Choose the column with the ticket id.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();
  });

  it("reads a Ticket Tailor door list: buyer vs attendee names, pass kinds and teams the organizer can change", async () => {
    const { api, importTickets } = fakeApi();
    const user = userEvent.setup();
    render(<TicketImport api={api} />);
    const door = [
      "Name,Ticket type,Ticket code,Order ID,Status,Checked-in,Group ticket code,Name,Dance Role,Choose your faction,Share your instagram (optional),Email address",
      "Jonas Becker,Mystery Full Pass,Xk7Pq2R,684,,No,,Jonas Becker,Leader,Piroufae(green),@jonas,jonas@x.test",
      "Jonas Becker,Mystery Full Pass,Lm3Np8W,684,,No,,Lena Vogel,Follower,I feel adventurous; you choose for me,,jonas@x.test",
      "Katharina Brandt,Battle Pass,Tr0R1ka,700,,No,,Kati,Role Rotation,spinvokers (red),https://www.instagram.com/kati.dances?igsh=x,kati@x.test",
    ].join("\n");
    await user.upload(fileInput(), new File([door], "doorlist.csv", { type: "text/csv" }));
    const mapping = await screen.findByTestId("ticket-mapping");
    expect(within(mapping).getByRole("combobox", { name: "Buyer name" })).toHaveTextContent("Name");
    expect(within(mapping).getByRole("combobox", { name: "Attendee's own name (their answer)" })).toHaveTextContent("Name");
    expect(within(mapping).getByRole("combobox", { name: "Buyer email" })).toHaveTextContent("Email address");
    expect(within(mapping).getByRole("combobox", { name: "Attendee email" })).toHaveTextContent("Not in the file");
    expect(within(mapping).getByRole("combobox", { name: "Team" })).toHaveTextContent("Choose your faction");

    expect(screen.getByLabelText("Pass kind of Battle Pass")).toHaveValue("Battle pass");
    expect(screen.getByLabelText("Pass kind of Mystery Full Pass")).toHaveValue("Full pass");
    expect(screen.getByLabelText("Team for Piroufae(green)")).toHaveValue("Piroufae");
    expect(screen.getByLabelText("Team for I feel adventurous; you choose for me")).toHaveValue("");
    await user.clear(screen.getByLabelText("Team for spinvokers (red)"));
    await user.type(screen.getByLabelText("Team for spinvokers (red)"), "Spinvokers");
    expect(screen.getByRole("switch", { name: "Same email and same name are one person" })).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => { expect(importTickets).toHaveBeenCalledTimes(1); });
    const rows = importTickets.mock.calls[0]?.[1] ?? [];
    expect(rows.map((r) => [r.holder_name, r.holder_alias, r.buyer_name, r.buyer_email, r.holder_email, r.pass_kind, r.team, r.dance_role, r.instagram])).toEqual([
      ["Jonas Becker", null, "Jonas Becker", "jonas@x.test", null, "Full pass", "Piroufae", "Leader", "jonas"],
      ["Lena Vogel", null, "Jonas Becker", "jonas@x.test", null, "Full pass", null, "Follower", null],
      ["Katharina Brandt", "Kati", "Katharina Brandt", "kati@x.test", null, "Battle pass", "Spinvokers", "Role Rotation", "kati.dances"],
    ]);
    expect(importTickets.mock.calls[0]?.[2]).toMatchObject({ group: false });
  });

  it("takes a CSV dropped on the file box", async () => {
    const { api } = fakeApi();
    render(<TicketImport api={api} />);
    const box = screen.getByRole("button", { name: "Upload the ticket list" });
    expect(box).toHaveTextContent("Drop a CSV file or browse");
    const file = new File(["Ticket ID,Name\nTT-9,Ana\n"], "dropped.csv", { type: "text/csv" });
    fireEvent.dragOver(box, { dataTransfer: { files: [file] } });
    expect(box.className).toContain("border-chrome-accent");
    fireEvent.drop(box, { dataTransfer: { files: [file] } });
    expect(await screen.findByTestId("ticket-mapping")).toBeInTheDocument();
    expect(box).toHaveTextContent("dropped.csv");
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as FreePassesModule from "@/lib/editor/ticket-free-passes";

const { api } = vi.hoisted(() => ({
  api: { fetchFreePasses: vi.fn(), giveFreePasses: vi.fn(), cancelFreePass: vi.fn() },
}));
vi.mock("@/lib/editor/ticket-free-passes", async (importOriginal) => ({
  ...(await importOriginal<typeof FreePassesModule>()),
  ...api,
}));

import { TicketFreePasses } from "../TicketFreePasses";

const passes = [{ id: "pass-full01", name: "Full pass", price: 12000 }, { id: "pass-party1", name: "Party pass", price: 4000 }];
const content = { ticket_passes: [] };

function renderBlock() {
  return render(<TicketFreePasses pageId="page-1" sectionId="s1" passes={passes} content={content} page={{ title: "Fest", language: "es" }} />);
}

describe("TicketFreePasses", () => {
  beforeEach(() => {
    api.fetchFreePasses.mockReset().mockResolvedValue([]);
    api.giveFreePasses.mockReset();
    api.cancelFreePass.mockReset().mockResolvedValue(undefined);
  });

  it("imports a CSV, flags the rows that need fixing and gives the ready ones", async () => {
    api.giveFreePasses.mockResolvedValue([{ ok: true, number: "K7QX3M9AB2", emailed: true }]);
    renderBlock();
    expect(await screen.findByText("No free or cash passes given yet.")).toBeInTheDocument();
    const csv = new File(["name,email,role,pass\nAna Artist,ana@fest.test,Leader,Full pass\nBo,nope,Follower,VIP\n"], "guests.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("CSV file of free passes"), { target: { files: [csv] } });
    expect(await screen.findByText("2 people read from guests.csv.")).toBeInTheDocument();
    expect(screen.getByText("email not valid, unknown pass")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Give 1 pass" }));
    await waitFor(() => { expect(api.giveFreePasses).toHaveBeenCalled(); });
    const [pageId, page, section, people] = api.giveFreePasses.mock.calls[0] as unknown[];
    expect(pageId).toBe("page-1");
    expect(page).toEqual({ title: "Fest", language: "es" });
    expect(section).toEqual({ id: "s1", content });
    expect(people).toEqual([expect.objectContaining({ name: "Ana Artist", email: "ana@fest.test", role: "Leader", pass: "pass-full01" })]);
    expect(await screen.findByText("1 pass given.")).toBeInTheDocument();
    // The row that needs fixing stays.
    expect(screen.getByText("Bo")).toBeInTheDocument();
    expect(screen.queryByText("Ana Artist")).not.toBeInTheDocument();
  });

  it("adds a pass paid in cash by hand, at the pass's price unless changed, and reports a full pass", async () => {
    api.giveFreePasses.mockResolvedValue([{ ok: false, error: "no_seats" }]);
    renderBlock();
    await screen.findByText("No free or cash passes given yet.");
    await userEvent.click(screen.getByRole("radio", { name: "Paid in cash" }));
    const amount = screen.getByLabelText("Amount paid (EUR)");
    expect(amount).toHaveValue("120");
    await userEvent.type(screen.getByLabelText("Full name"), "Luis Local");
    await userEvent.type(screen.getByLabelText("Email"), "luis@fest.test");
    await userEvent.click(screen.getByRole("combobox", { name: "Dance role" }));
    await userEvent.click(await screen.findByRole("option", { name: "Follower" }));
    await userEvent.clear(amount);
    await userEvent.type(amount, "100");
    await userEvent.click(screen.getByRole("button", { name: /Add to the list/ }));
    await userEvent.click(screen.getByRole("button", { name: "Give 1 pass" }));
    await waitFor(() => { expect(api.giveFreePasses).toHaveBeenCalled(); });
    const people = (api.giveFreePasses.mock.calls[0] as unknown[])[3];
    expect(people).toEqual([expect.objectContaining({ name: "Luis Local", payment: "cash", amount: "100", pass: "pass-full01" })]);
    expect(await screen.findByText(/1 paid in cash had no seat left on its pass\./)).toBeInTheDocument();
    // Not given: it stays in the list to retry.
    expect(screen.getByText("Luis Local")).toBeInTheDocument();
  });

  it("lists the given passes and cancels one after asking", async () => {
    api.fetchFreePasses.mockResolvedValue([
      { number: "K7QX3M9AB2", name: "Ana Artist", email: "ana@fest.test", passId: "pass-full01", passName: "Full pass", role: "Leader", status: "valid", createdAt: 1, emailed: true, payment: "cash", amount: 12000 },
      { number: "Z9Y8X7W6V5", name: "Bo", email: "bo@fest.test", passId: "pass-party1", passName: "Party pass", role: "Follower", status: "void", createdAt: 1, emailed: false, payment: "free", amount: 0 },
    ]);
    renderBlock();
    expect(await screen.findByText("K7QX3-M9AB2")).toBeInTheDocument();
    expect(screen.getByText("Email sent")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText(/Paid in cash · .*120\.00/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Given free passes" })).getByText("Free")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.cancelFreePass).not.toHaveBeenCalled();
    expect(screen.getByText(/its seat is free again/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel pass" }));
    await waitFor(() => { expect(api.cancelFreePass).toHaveBeenCalledWith("page-1", "s1", "K7QX3M9AB2"); });
  });
});

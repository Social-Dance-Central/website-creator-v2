import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const passes = [{ id: "pass-full01", name: "Full pass" }, { id: "pass-party1", name: "Party pass" }];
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
    expect(await screen.findByText("No free passes given yet.")).toBeInTheDocument();
    const csv = new File(["name,email,role,pass\nAna Artist,ana@fest.test,Leader,Full pass\nBo,nope,Follower,VIP\n"], "guests.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("CSV file of free passes"), { target: { files: [csv] } });
    expect(await screen.findByText("2 people read from guests.csv.")).toBeInTheDocument();
    expect(screen.getByText("email not valid, unknown pass")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Give 1 free pass" }));
    await waitFor(() => { expect(api.giveFreePasses).toHaveBeenCalled(); });
    const [pageId, page, section, people] = api.giveFreePasses.mock.calls[0] as unknown[];
    expect(pageId).toBe("page-1");
    expect(page).toEqual({ title: "Fest", language: "es" });
    expect(section).toEqual({ id: "s1", content });
    expect(people).toEqual([expect.objectContaining({ name: "Ana Artist", email: "ana@fest.test", role: "Leader", pass: "pass-full01" })]);
    expect(await screen.findByText("1 free pass given.")).toBeInTheDocument();
    // The row that needs fixing stays.
    expect(screen.getByText("Bo")).toBeInTheDocument();
    expect(screen.queryByText("Ana Artist")).not.toBeInTheDocument();
  });

  it("lists the given passes and cancels one after asking", async () => {
    api.fetchFreePasses.mockResolvedValue([
      { number: "K7QX3M9AB2", name: "Ana Artist", email: "ana@fest.test", passId: "pass-full01", passName: "Full pass", role: "Leader", status: "valid", createdAt: 1, emailed: true },
      { number: "Z9Y8X7W6V5", name: "Bo", email: "bo@fest.test", passId: "pass-party1", passName: "Party pass", role: "Follower", status: "void", createdAt: 1, emailed: false },
    ]);
    renderBlock();
    expect(await screen.findByText("K7QX3-M9AB2")).toBeInTheDocument();
    expect(screen.getByText("Email sent")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.cancelFreePass).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel free pass" }));
    await waitFor(() => { expect(api.cancelFreePass).toHaveBeenCalledWith("page-1", "s1", "K7QX3M9AB2"); });
  });
});

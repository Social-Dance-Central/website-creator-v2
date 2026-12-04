import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as StatsModule from "@/lib/editor/ticket-stats";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));
vi.mock("@/lib/editor/ticket-stats", async (importOriginal) => ({
  ...(await importOriginal<typeof StatsModule>()),
  fetchTicketStats: fetchMock,
}));

import { TicketSales } from "../TicketSales";

const passes = [{ id: "pass-full", name: "Full pass", capacity: 100 }, { id: "pass-party", name: "Party pass", capacity: null }];

describe("TicketSales", () => {
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({
      sold: 4, free: 1, refunded: 1,
      passes: [{ passId: "pass-full", passName: "Full pass", sold: 3, free: 1, refunded: 0, roles: { Leader: 2, Follower: 1, RoleRotation: 1 } }],
      roles: [{ role: "Leader", sold: 1, free: 1 }, { role: "Follower", sold: 2, free: 0 }, { role: "RoleRotation", sold: 1, free: 0 }],
      countries: [{ country: "ES", tickets: 3 }, { country: null, tickets: 1 }],
    });
  });

  it("shows the totals, each pass against its seats, the role balance and the countries", async () => {
    render(<TicketSales pageId="page-1" sectionId="s1" passes={passes} />);
    await screen.findByText("3 of 100");
    expect(fetchMock).toHaveBeenCalledWith("page-1", "s1");
    expect(screen.getByText("Sold").nextSibling).toHaveTextContent("4");
    expect(screen.getByText("Free passes").nextSibling).toHaveTextContent("1");
    expect(screen.getByText("Refunded").nextSibling).toHaveTextContent("1");
    expect(screen.getByText("Party pass")).toBeInTheDocument();
    expect(screen.getByText(/Leader 2 · Follower 1 · RoleRotation 1/)).toBeInTheDocument();
    const roles = screen.getByRole("list", { name: "Dance roles" });
    expect(within(roles).getByText("Leader").nextSibling).toHaveTextContent("2 · 40%");
    expect(within(roles).getByText("RoleRotation")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Countries" })).getByText("Spain").nextSibling).toHaveTextContent("3 · 75%");
    expect(screen.getByText(/Unknown: tickets paid before/)).toBeInTheDocument();
  });

  it("reads again on Refresh and shows a failure", async () => {
    render(<TicketSales pageId="page-1" sectionId="s1" passes={passes} />);
    await screen.findByText("3 of 100");
    fetchMock.mockRejectedValueOnce(new Error("This site has no ticket database yet"));
    await userEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("no ticket database yet"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks to save a page that has no id yet", () => {
    render(<TicketSales sectionId="s1" passes={passes} />);
    expect(screen.getByText("Save the page first to see its sales.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

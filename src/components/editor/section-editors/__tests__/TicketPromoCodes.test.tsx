import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api } = vi.hoisted(() => ({
  api: { fetchPromoCodes: vi.fn(), createPromoCode: vi.fn(), changePromoCode: vi.fn() },
}));
vi.mock("@/lib/editor/ticket-promo-codes", () => api);

import { TicketPromoCodes } from "../TicketPromoCodes";

const passes = [{ id: "pass-full01", name: "Full pass" }, { id: "pass-party1", name: "Party pass" }];

function renderCodes() {
  return render(<TicketPromoCodes pageId="page-1" sectionId="s1" passes={passes} currency="eur" />);
}

describe("TicketPromoCodes", () => {
  beforeEach(() => {
    api.fetchPromoCodes.mockReset();
    api.createPromoCode.mockReset().mockResolvedValue(undefined);
    api.changePromoCode.mockReset().mockResolvedValue(undefined);
  });

  it("lists the section's codes with their uses, state and passes", async () => {
    api.fetchPromoCodes.mockResolvedValue([
      { code: "SUMMER", amount: 2000, passIds: ["pass-full01"], maxUses: 50, expiresAt: null, active: true, uses: 3 },
      { code: "STAFF", amount: 1000, passIds: null, maxUses: null, expiresAt: null, active: false, uses: 0 },
    ]);
    renderCodes();
    expect(await screen.findByText("SUMMER")).toBeInTheDocument();
    expect(screen.getByText(/−€20\.00 · Full pass/)).toBeInTheDocument();
    expect(screen.getByText("3 of 50 used")).toBeInTheDocument();
    expect(screen.getByText("Paused")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Resume STAFF" }));
    expect(api.changePromoCode).toHaveBeenCalledWith("page-1", "s1", "STAFF", "resume");
  });

  it("makes a code in cents, upper-case, for the chosen passes, with a limit", async () => {
    api.fetchPromoCodes.mockResolvedValue([]);
    renderCodes();
    expect(await screen.findByText("No promo codes yet.")).toBeInTheDocument();
    const add = screen.getByRole("button", { name: "Add code" });
    expect(add).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Code"), "early bird");
    await userEvent.type(screen.getByLabelText("Off each ticket (EUR)"), "12.50");
    await userEvent.click(screen.getByRole("checkbox", { name: "All passes" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Party pass" }));
    await userEvent.type(screen.getByLabelText("Max uses"), "20");
    await userEvent.click(add);
    await waitFor(() => { expect(api.createPromoCode).toHaveBeenCalled(); });
    expect(api.createPromoCode).toHaveBeenCalledWith("page-1", "s1", {
      code: "EARLYBIRD", amount: 1250, passIds: ["pass-party1"], maxUses: 20, expiresAt: null,
    });
  });

  it("asks before deleting, and shows why the database can't be reached", async () => {
    api.fetchPromoCodes.mockResolvedValueOnce([{ code: "SUMMER", amount: 2000, passIds: null, maxUses: null, expiresAt: null, active: true, uses: 0 }]);
    renderCodes();
    await userEvent.click(await screen.findByRole("button", { name: "Delete SUMMER" }));
    expect(api.changePromoCode).not.toHaveBeenCalled();
    api.fetchPromoCodes.mockRejectedValueOnce(new Error("This site has no ticket database yet"));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(api.changePromoCode).toHaveBeenCalledWith("page-1", "s1", "SUMMER", "delete");
    expect(await screen.findByRole("alert")).toHaveTextContent("This site has no ticket database yet");
  });
});

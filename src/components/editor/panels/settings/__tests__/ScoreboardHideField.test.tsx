/**
 * Settings → App layout → "Scoreboard points": choosing Hide saves the order the app
 * keeps while hidden — the LIVE ranking (festival backend), not the published points
 * (which can all be 0 and would freeze the cards in the wrong order). Show clears it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Page } from "@/types";
import type * as LiveScores from "@/hooks/public/use-live-scores";

const backend = { url: "https://festival.supabase.co", anonKey: "anon" };
const fetchBackendScores = vi.fn();
vi.mock("@/lib/public/app-backend-public", () => ({ appBackendFromPage: (page: Partial<Page>) => (page.app_backend_url ? backend : null) }));
vi.mock("@/hooks/public/use-live-scores", async (importOriginal) => ({
  ...(await importOriginal<typeof LiveScores>()),
  fetchBackendScores: (...args: unknown[]) => fetchBackendScores(...args) as unknown,
}));

const { ScoreboardHideField, captureTeamOrder } = await import("../ScoreboardHideField");

/** Published points all 0 (as on a live app whose totals come from the backend). */
const makePage = (overrides: Partial<Page> = {}) =>
  ({
    id: "page-1",
    app_mode: true,
    app_teams: true,
    sections: [
      {
        id: "s",
        type: "schedule",
        show: true,
        sort_order: 0,
        content: {
          teams: [
            { id: "eledancers", name: "Eledancers", points: 0 },
            { id: "piroufae", name: "Piroufae", points: 0 },
            { id: "spinvokers", name: "Spinvokers", points: 0 },
          ],
        },
      },
    ],
    ...overrides,
  }) as unknown as Page;

/** Live totals: board + members (Piroufae 947, Eledancers 924, Spinvokers 909). */
const LIVE = {
  updatedAt: 1,
  points: { eledancers: 110, piroufae: 0, spinvokers: 20 },
  members: { piroufae: 947, eledancers: 814, spinvokers: 889 },
};

describe("captureTeamOrder", () => {
  beforeEach(() => { fetchBackendScores.mockReset(); });

  it("ranks by the live totals (board + members) when the backend answers", async () => {
    fetchBackendScores.mockResolvedValue(LIVE);
    expect(await captureTeamOrder(makePage({ app_backend_url: "x" }))).toEqual({
      ids: ["piroufae", "eledancers", "spinvokers"],
      source: "live",
    });
  });

  it("falls back to the published points without a backend or when the read fails", async () => {
    expect(await captureTeamOrder(makePage())).toEqual({ ids: ["eledancers", "piroufae", "spinvokers"], source: "published" });
    fetchBackendScores.mockRejectedValue(new Error("offline"));
    expect((await captureTeamOrder(makePage({ app_backend_url: "x" }))).source).toBe("published");
  });
});

describe("ScoreboardHideField", () => {
  beforeEach(() => { fetchBackendScores.mockReset(); });

  it("Hide saves the live order with the setting", async () => {
    fetchBackendScores.mockResolvedValue(LIVE);
    const updatePage = vi.fn();
    render(<ScoreboardHideField page={makePage({ app_backend_url: "x" })} hidden={false} updatePage={updatePage} />);
    await userEvent.setup().click(screen.getByRole("radio", { name: "Hide (-)" }));
    await waitFor(() => {
      expect(updatePage).toHaveBeenCalledWith({
        app_scores_hidden: true,
        app_scores_hidden_order: ["piroufae", "eledancers", "spinvokers"],
      });
    });
  });

  it("Show clears the saved order", async () => {
    const updatePage = vi.fn();
    render(
      <ScoreboardHideField page={makePage({ app_scores_hidden: true, app_scores_hidden_order: ["piroufae"] })} hidden updatePage={updatePage} />,
    );
    await userEvent.setup().click(screen.getByRole("radio", { name: "Show" }));
    expect(updatePage).toHaveBeenCalledWith({ app_scores_hidden: false, app_scores_hidden_order: [] });
  });

  it("shows the kept order by team name while hidden", () => {
    render(
      <ScoreboardHideField
        page={makePage({ app_scores_hidden: true, app_scores_hidden_order: ["piroufae", "eledancers", "spinvokers"] })}
        hidden
        updatePage={vi.fn()}
      />,
    );
    expect(document.querySelector("[data-hidden-order]")?.textContent).toBe("Order kept: 1. Piroufae · 2. Eledancers · 3. Spinvokers");
  });

  it("drops a read that finishes after the organizer switched back to Show", async () => {
    let finish: (value: unknown) => void = () => undefined;
    fetchBackendScores.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const updatePage = vi.fn();
    render(<ScoreboardHideField page={makePage({ app_backend_url: "x" })} hidden={false} updatePage={updatePage} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("radio", { name: "Hide (-)" }));
    await user.click(screen.getByRole("radio", { name: "Show" }));
    finish(LIVE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(updatePage).toHaveBeenCalledTimes(1);
    expect(updatePage).toHaveBeenCalledWith({ app_scores_hidden: false, app_scores_hidden_order: [] });
  });
});

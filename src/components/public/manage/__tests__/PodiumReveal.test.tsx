/**
 * PodiumReveal's two modes:
 * - public page (showControls off, autoAdvanceMs set): no buttons; one click plays the
 *   whole sequence 3rd → 2nd → 1st, one place every autoAdvanceMs;
 * - the reveal uses the real points the caller passes (top three, ranked).
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PodiumReveal } from "../PodiumReveal";
import type { PublicScheduleTeam } from "@/lib/public/schedule";

const team = (id: string, name: string, points: number): PublicScheduleTeam => ({ id, name, fullName: name, points });

/** data-revealed for the given 1-based rank. */
const revealed = (rank: number) => document.querySelector(`[data-rank="${String(rank)}"]`)?.getAttribute("data-revealed");

afterEach(() => { vi.useRealTimers(); });

describe("PodiumReveal auto mode (public /podium)", () => {
  const teams = [team("a", "Alpha", 10), team("b", "Beta", 30), team("c", "Gamma", 20)];

  it("shows no control buttons", () => {
    render(<PodiumReveal teams={teams} showControls={false} autoAdvanceMs={2000} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("plays 3rd → 2nd → 1st on a single click, one place every autoAdvanceMs", () => {
    vi.useFakeTimers();
    render(<PodiumReveal teams={teams} showControls={false} autoAdvanceMs={2000} />);
    // Ranks by points: Beta=1, Gamma=2, Alpha=3. Nothing shown until the click.
    expect(revealed(1)).toBe("false");
    expect(revealed(2)).toBe("false");
    expect(revealed(3)).toBe("false");

    fireEvent.click(screen.getByTestId("podium-stage"));
    // 3rd place first.
    expect(revealed(3)).toBe("true");
    expect(revealed(2)).toBe("false");
    expect(revealed(1)).toBe("false");

    act(() => { vi.advanceTimersByTime(2000); });
    expect(revealed(2)).toBe("true");
    expect(revealed(1)).toBe("false");

    act(() => { vi.advanceTimersByTime(2000); });
    expect(revealed(1)).toBe("true");
  });
});

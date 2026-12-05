import { afterEach, describe, expect, it, vi } from "vitest";
import { FAKE_BACKEND_URL, installFakeFestivalBackend } from "../fake-festival-backend";

describe("installFakeFestivalBackend", () => {
  const original = window.fetch;
  afterEach(() => {
    window.fetch = original;
    vi.useRealTimers();
  });

  it("answers the fake origin, passes other URLs through, and restores fetch on cleanup", async () => {
    const real = vi.fn(async () => new Response("real"));
    window.fetch = real as unknown as typeof fetch;
    vi.useFakeTimers();

    const restore = installFakeFestivalBackend();
    expect(window.fetch).not.toBe(real);

    const fake = window.fetch(`${FAKE_BACKEND_URL}/rest/v1/rpc/organizer_push_stats`);
    await vi.advanceTimersByTimeAsync(300);
    expect(await (await fake).json()).toEqual([{ subscribers: 120, stale: 2 }]);
    expect(real).not.toHaveBeenCalled();

    await window.fetch("https://example.com/x");
    expect(real).toHaveBeenCalledTimes(1);

    restore();
    expect(window.fetch).toBe(real);
  });

  it("reports each session's own survey submission (an anonymous one earns no team point)", async () => {
    window.fetch = vi.fn(async () => new Response("real")) as unknown as typeof fetch;
    vi.useFakeTimers();
    const restore = installFakeFestivalBackend();
    const rpc = async (name: string, token: string) => {
      const pending = window.fetch(`${FAKE_BACKEND_URL}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ p_survey_id: "bb26", p_answers: { overall: 5 } }),
      });
      await vi.advanceTimersByTimeAsync(300);
      return (await pending).json() as Promise<Record<string, unknown>>;
    };

    expect(await rpc("submit_survey", "dev-anon")).toEqual({ status: "submitted", team: null, points: 0, counted: false });
    expect(await rpc("survey_status", "dev-anon")).toEqual({ status: "submitted", team: null, points: 0 });
    expect(await rpc("submit_survey", "dev-anon")).toEqual({ status: "already", team: null, points: 0, counted: false });
    // The signed-in account (another session) has not answered yet, then earns the Piroufae a point.
    expect(await rpc("survey_status", "dev")).toEqual({ status: "open", team: null, points: 1 });
    expect(await rpc("submit_survey", "dev")).toEqual({ status: "submitted", team: "Piroufae", points: 1, counted: true });
    expect(await rpc("survey_status", "dev")).toEqual({ status: "submitted", team: "Piroufae", points: 1 });
    restore();
  });

  it("a stale demo survey reads open but refuses answers as stale_answers; empty answers are bad_answers", async () => {
    window.fetch = vi.fn(async () => new Response("real")) as unknown as typeof fetch;
    vi.useFakeTimers();
    const restore = installFakeFestivalBackend({ surveyState: "stale" });
    const rpc = async (name: string, answers: Record<string, unknown>) => {
      const pending = window.fetch(`${FAKE_BACKEND_URL}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { Authorization: "Bearer dev-anon" },
        body: JSON.stringify({ p_survey_id: "bb26", p_answers: answers }),
      });
      await vi.advanceTimersByTimeAsync(300);
      const res = await pending;
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    expect((await rpc("survey_status", {})).body).toEqual({ status: "open", team: null, points: 1 });
    expect(await rpc("submit_survey", {})).toEqual({ status: 400, body: { code: "22023", message: "bad_answers" } });
    expect(await rpc("submit_survey", { overall: 5 })).toEqual({ status: 400, body: { code: "22023", message: "stale_answers" } });
    restore();
  });

  it("does not clobber a fetch someone else wrapped after install", () => {
    const restore = installFakeFestivalBackend();
    const later = vi.fn() as unknown as typeof fetch;
    window.fetch = later;
    restore();
    expect(window.fetch).toBe(later);
  });
});

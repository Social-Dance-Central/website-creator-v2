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

  it("does not clobber a fetch someone else wrapped after install", () => {
    const restore = installFakeFestivalBackend();
    const later = vi.fn() as unknown as typeof fetch;
    window.fetch = later;
    restore();
    expect(window.fetch).toBe(later);
  });
});

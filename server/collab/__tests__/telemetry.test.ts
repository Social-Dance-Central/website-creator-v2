// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock("@sentry/node", () => ({ captureException }));

import { captureCollabOnce } from "../telemetry.js";

describe("captureCollabOnce", () => {
  beforeEach(() => captureException.mockClear());

  it("captures once per dedupe key (a wedged page never spams the quota)", () => {
    const key = `save:${crypto.randomUUID()}:23514`;
    captureCollabOnce(key, new Error("boom"), { pageId: "p", pg_code: "23514" });
    captureCollabOnce(key, new Error("boom"), { pageId: "p", pg_code: "23514" });
    captureCollabOnce(key, new Error("boom"), { pageId: "p", pg_code: "23514" });
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  it("captures distinct keys separately (different page / PG code re-alerts)", () => {
    captureCollabOnce(`k-${crypto.randomUUID()}`, new Error("a"), {});
    captureCollabOnce(`k-${crypto.randomUUID()}`, new Error("b"), {});
    expect(captureException).toHaveBeenCalledTimes(2);
  });

  it("tags with source=collab, keeps defined tags, drops undefined ones", () => {
    captureCollabOnce(`t-${crypto.randomUUID()}`, new Error("x"), {
      pageId: "abc", pg_code: undefined, reason: "save-rejected",
    });
    const opts = captureException.mock.calls[0]![1] as { tags: Record<string, string>; level: string };
    expect(opts.level).toBe("error");
    expect(opts.tags).toMatchObject({ source: "collab", pageId: "abc", reason: "save-rejected" });
    expect(opts.tags).not.toHaveProperty("pg_code");
  });

  it("wraps a non-Error value in an Error", () => {
    captureCollabOnce(`w-${crypto.randomUUID()}`, "just a string", {});
    expect((captureException.mock.calls[0]![0] as Error).message).toBe("just a string");
  });
});

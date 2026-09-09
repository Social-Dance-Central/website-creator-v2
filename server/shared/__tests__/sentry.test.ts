// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/node";
import { initSentry } from "../sentry.js";

vi.mock("@sentry/node", () => ({ init: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("editor Sentry origin-secret redaction", () => {
  it.each(["beforeSend", "beforeSendTransaction"] as const)("strips the credential through %s", async (hook) => {
    vi.stubEnv("SENTRY_DSN", "https://test@example.com/1");
    initSentry("web");
    const options = vi.mocked(Sentry.init).mock.calls[0]?.[0];
    expect(options?.[hook]).toBeTypeOf("function");

    const requestData = {
      headers: {
        "x-sdc-origin-verify": "secret-lowercase",
        "X-SDC-Origin-Verify": "secret-mixed-case",
        "content-type": "application/json",
      },
    };
    const result = hook === "beforeSend"
      ? await options?.beforeSend?.({ type: undefined, request: requestData }, {})
      : await options?.beforeSendTransaction?.({ type: "transaction", request: requestData }, {});
    expect(result).toMatchObject({
      request: { headers: { "content-type": "application/json" } },
    });
    expect(JSON.stringify(result)).not.toContain("secret-");
    const withoutRequest = hook === "beforeSend"
      ? await options?.beforeSend?.({ type: undefined }, {})
      : await options?.beforeSendTransaction?.({ type: "transaction" }, {});
    expect(withoutRequest).toEqual(hook === "beforeSend" ? { type: undefined } : { type: "transaction" });
  });

  it("does not change the worker's event processing", () => {
    vi.stubEnv("SENTRY_DSN", "https://test@example.com/1");
    initSentry("worker");
    expect(vi.mocked(Sentry.init).mock.calls[0]?.[0]).not.toHaveProperty("beforeSend");
    expect(vi.mocked(Sentry.init).mock.calls[0]?.[0]).not.toHaveProperty("beforeSendTransaction");
  });

  it("does not initialize telemetry without a DSN", () => {
    vi.stubEnv("SENTRY_DSN", "");
    initSentry("web");
    expect(Sentry.init).not.toHaveBeenCalled();
  });
});

// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/node";
import { initSentry } from "../sentry.js";

vi.mock("@sentry/node", () => ({ init: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

function initOptions(component: "web" | "worker" | "collab") {
  vi.stubEnv("SENTRY_DSN", "https://test@example.com/1");
  initSentry(component);
  const options = vi.mocked(Sentry.init).mock.calls[0]?.[0];
  if (!options) throw new Error("Sentry.init was not called");
  return options;
}

type StreamedSpan = Parameters<NonNullable<Sentry.NodeOptions["beforeSendSpan"]>>[0];

describe("editor Sentry origin-secret redaction", () => {
  it("strips the credential from error events through beforeSend", async () => {
    const options = initOptions("web");
    const result = await options.beforeSend?.({
      type: undefined,
      request: {
        headers: {
          "x-sdc-origin-verify": "secret-lowercase",
          "X-SDC-Origin-Verify": "secret-mixed-case",
          "content-type": "application/json",
        },
      },
    }, {});
    expect(result).toMatchObject({ request: { headers: { "content-type": "application/json" } } });
    expect(JSON.stringify(result)).not.toContain("secret-");
    expect(await options.beforeSend?.({ type: undefined }, {})).toEqual({ type: undefined });
  });

  it("strips the credential from span attributes through beforeSendSpan", () => {
    // Sentry 11 streams spans and ignores beforeSendTransaction, so spans are
    // scrubbed here instead.
    const options = initOptions("web");
    expect(options).not.toHaveProperty("beforeSendTransaction");
    const span = {
      attributes: {
        "http.request.header.x-sdc-origin-verify": "secret-dash",
        "http.request.header.x_sdc_origin_verify": "secret-underscore",
        "http.request.header.X-SDC-Origin-Verify": "secret-mixed-case",
        "http.request.method": "GET",
      },
    } as unknown as StreamedSpan;
    expect(options.beforeSendSpan?.(span).attributes).toEqual({ "http.request.method": "GET" });
  });

  it("does not change the worker's event processing", () => {
    const options = initOptions("worker");
    expect(options).not.toHaveProperty("beforeSend");
    expect(options).not.toHaveProperty("beforeSendSpan");
  });

  it.each(["web", "worker", "collab"] as const)("collects no personal data for %s", (component) => {
    const options = initOptions(component);
    expect(options).not.toHaveProperty("sendDefaultPii");
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    });
  });

  it("does not initialize telemetry without a DSN", () => {
    vi.stubEnv("SENTRY_DSN", "");
    initSentry("web");
    expect(Sentry.init).not.toHaveBeenCalled();
  });
});

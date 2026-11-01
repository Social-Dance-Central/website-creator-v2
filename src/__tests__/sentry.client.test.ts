import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const init = vi.fn();
vi.mock("@sentry/react", () => ({ init }));

interface InitOptions {
  dsn: string;
  dataCollection: unknown;
  sendDefaultPii?: boolean;
  tracesSampleRate: number;
  initialScope: unknown;
  ignoreErrors: unknown;
}
/** The options of the first `Sentry.init` call since the last clear. */
function initOptions(): InitOptions {
  const options = init.mock.calls[0]?.[0] as InitOptions | undefined;
  if (!options) throw new Error("Sentry.init was not called");
  return options;
}

/**
 * Sentry 11 turned `sendDefaultPii: false` into per-category `dataCollection`
 * whose defaults collect MORE. The editor must keep every PII category off
 * explicitly; this pins that posture so a Sentry upgrade or a careless edit
 * cannot silently start shipping user info, cookies, headers or bodies.
 */
describe("initSentryClient", () => {
  beforeEach(() => {
    init.mockClear();
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends nothing and does not init when no DSN is configured", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "");
    const { initSentryClient } = await import("../sentry.client.ts");
    initSentryClient();
    expect(init).not.toHaveBeenCalled();
  });

  it("keeps every data-collection category off", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "https://public@example.ingest.sentry.io/1");
    const { initSentryClient } = await import("../sentry.client.ts");
    initSentryClient();

    expect(init).toHaveBeenCalledTimes(1);
    const options = initOptions();
    expect(options.dsn).toBe("https://public@example.ingest.sentry.io/1");
    expect(options.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    });
    // The legacy switch must not be re-enabled alongside the new block.
    expect(options.sendDefaultPii).not.toBe(true);
  });

  it("defaults to errors-only tracing and honours the sample-rate env", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "https://public@example.ingest.sentry.io/1");
    const { initSentryClient } = await import("../sentry.client.ts");
    initSentryClient();
    expect(initOptions().tracesSampleRate).toBe(0);

    init.mockClear();
    vi.stubEnv("VITE_SENTRY_TRACES_SAMPLE_RATE", "0.25");
    initSentryClient();
    expect(initOptions().tracesSampleRate).toBe(0.25);
  });

  it("tags events as the editor and ignores benign lock errors", async () => {
    vi.stubEnv("VITE_SENTRY_DSN", "https://public@example.ingest.sentry.io/1");
    const { initSentryClient } = await import("../sentry.client.ts");
    const { BENIGN_LOCK_ERROR_PATTERNS } = await import("../install-lock-rejection-suppressor.ts");
    initSentryClient();
    const options = initOptions();
    expect(options.initialScope).toEqual({ tags: { component: "editor" } });
    expect(options.ignoreErrors).toBe(BENIGN_LOCK_ERROR_PATTERNS);
  });
});

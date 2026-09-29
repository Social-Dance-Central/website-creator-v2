import {
  BENIGN_LOCK_ERROR_PATTERNS,
  isBenignLockRejection,
} from "@/install-lock-rejection-suppressor";

const STEAL_MESSAGE = "Lock broken by another request with the 'steal' option.";
const STOLEN_MESSAGE = "Lock was stolen by another request";
const STOLE_IT_MESSAGE =
  "Acquiring an exclusive Navigator LockManager lock \"lock:sb-abc-auth-token\" was aborted because another request stole it";
const ACQUIRE_TIMEOUT_MESSAGE =
  "Acquiring an exclusive Navigator LockManager lock \"lock:sb-abc-auth-token\" immediately failed";
const NULL_LOCK_MESSAGE =
  "Navigator LockManager returned a null lock for name lock:sb-abc-auth-token, it appears this browser is not respecting the Web Locks API";

describe("isBenignLockRejection", () => {
  it("matches the native Web Locks steal AbortError (the prod incident)", () => {
    expect(isBenignLockRejection(new DOMException(STEAL_MESSAGE, "AbortError"))).toBe(true);
  });

  it("matches every auth-js lock message in BENIGN_LOCK_ERROR_PATTERNS", () => {
    for (const message of [
      STEAL_MESSAGE,
      STOLEN_MESSAGE,
      STOLE_IT_MESSAGE,
      ACQUIRE_TIMEOUT_MESSAGE,
      NULL_LOCK_MESSAGE,
    ]) {
      expect(isBenignLockRejection(new Error(message))).toBe(true);
    }
    // Six patterns; the sixth (type match) is exercised by the name-based test below.
    expect(BENIGN_LOCK_ERROR_PATTERNS.length).toBe(6);
  });

  it("matches NavigatorLockAcquireTimeoutError by error type even without a matching message", () => {
    const err = new Error("gotrue lock timed out");
    err.name = "NavigatorLockAcquireTimeoutError";
    expect(isBenignLockRejection(err)).toBe(true);
  });

  it("accepts plain strings as reasons", () => {
    expect(isBenignLockRejection(STEAL_MESSAGE)).toBe(true);
  });

  it("does NOT suppress genuine AbortErrors or unrelated errors", () => {
    // A real fetch/user abort must still surface.
    expect(isBenignLockRejection(new DOMException("The user aborted a request.", "AbortError"))).toBe(false);
    expect(isBenignLockRejection(new Error("boom"))).toBe(false);
    expect(isBenignLockRejection(null)).toBe(false);
    expect(isBenignLockRejection(undefined)).toBe(false);
    expect(isBenignLockRejection("")).toBe(false);
    expect(isBenignLockRejection({})).toBe(false);
  });
});

describe("installLockRejectionSuppressor", () => {
  beforeEach(() => {
    // Fresh module each test so the internal `installed` guard resets.
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function dispatchRejection(reason: unknown): Event {
    // jsdom does not expose the PromiseRejectionEvent constructor; a cancelable
    // Event carrying a `reason` is enough since the handler only reads `reason`.
    const event = new Event("unhandledrejection", { cancelable: true });
    Object.defineProperty(event, "reason", { value: reason });
    window.dispatchEvent(event);
    return event;
  }

  it("preventDefaults a benign lock rejection", async () => {
    const { installLockRejectionSuppressor } = await import(
      "@/install-lock-rejection-suppressor"
    );
    installLockRejectionSuppressor();
    const event = dispatchRejection(new DOMException(STEAL_MESSAGE, "AbortError"));
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves a genuine rejection alone (not prevented)", async () => {
    const { installLockRejectionSuppressor } = await import(
      "@/install-lock-rejection-suppressor"
    );
    installLockRejectionSuppressor();
    const event = dispatchRejection(new Error("boom"));
    expect(event.defaultPrevented).toBe(false);
  });

  it("registers the unhandledrejection listener only once (idempotent)", async () => {
    const spy = vi.spyOn(window, "addEventListener");
    const { installLockRejectionSuppressor } = await import(
      "@/install-lock-rejection-suppressor"
    );
    installLockRejectionSuppressor();
    installLockRejectionSuppressor();
    const rejectionListeners = spy.mock.calls.filter(
      ([type]) => type === "unhandledrejection",
    );
    expect(rejectionListeners).toHaveLength(1);
  });
});

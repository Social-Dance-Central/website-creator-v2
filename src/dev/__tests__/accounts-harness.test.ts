/**
 * The dev harness can reach the Accounts plugin: `?accounts=1` switches `app_accounts` on against the fake
 * festival backend (with or without `&notifications=1`), and the fake sign-in answers with a user id, so the
 * REAL account client signs in against it (without an id it refuses the answer as incomplete).
 */
import { afterEach, describe, expect, it } from "vitest";
import { resolveAppConfig } from "@/lib/public/app-config";
import { sharedAccountApi } from "@/lib/public/attendee-account";
import { SAMPLE_PAGE } from "../fixtures/sample-page";
import { applyAppHarness } from "../fixtures/app-harness";
import { FAKE_BACKEND_URL, FAKE_USER_ID, installFakeFestivalBackend } from "../fake-festival-backend";

const original = window.fetch;
afterEach(() => {
  window.fetch = original;
  window.history.replaceState(null, "", "/");
});

function harness(query: string) {
  window.history.replaceState(null, "", `/dev/app?${query}`);
  return resolveAppConfig(applyAppHarness(SAMPLE_PAGE));
}

describe("dev harness: ?accounts=1", () => {
  it("turns the Accounts plugin on against the fake backend, alone or with notifications", () => {
    const alone = harness("app=1&accounts=1");
    expect(alone.accounts).toBe(true);
    expect(alone.notifications).toBe(false);
    expect(alone.backend?.url).toBe(FAKE_BACKEND_URL);
    const both = harness("app=1&accounts=1&notifications=1");
    expect(both.accounts).toBe(true);
    expect(both.notifications).toBe(true);
  });

  it("leaves the plugin off without the parameter", () => {
    expect(harness("app=1").accounts).toBe(false);
    expect(harness("app=1&notifications=1").accounts).toBe(false);
  });

  it("lets the real account client sign in against the fake backend (the verify answer carries a user id)", async () => {
    localStorage.clear();
    const { backend } = harness("app=1&accounts=1");
    if (!backend) throw new Error("expected a backend");
    installFakeFestivalBackend();
    const api = sharedAccountApi(backend);
    await api.requestCode("dancer@fest.test");
    const account = await api.verifyCode("dancer@fest.test", "123456");
    expect(account.userId).toBe(FAKE_USER_ID);
    expect(account.email).toBe("dancer@fest.test");
    expect(api.account?.userId).toBe(FAKE_USER_ID);
  });
});

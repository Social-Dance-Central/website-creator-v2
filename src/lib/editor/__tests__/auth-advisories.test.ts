import { describe, expect, it, vi } from "vitest";
import { authAdvisories, fetchAuthAdvisories, parseAuthSettings } from "../auth-advisories";

const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("parseAuthSettings", () => {
  it("reads the provider switches and the sign-up switch", () => {
    expect(parseAuthSettings({ external: { anonymous_users: true, email: true }, disable_signup: false })).toEqual({ anonymous: true, email: true, signupDisabled: false });
    expect(parseAuthSettings({ external: { email: true }, disable_signup: true })).toEqual({ anonymous: false, email: true, signupDisabled: true });
  });

  it("rejects anything that is not a settings object", () => {
    expect(parseAuthSettings(null)).toBeNull();
    expect(parseAuthSettings("<html>")).toBeNull();
    expect(parseAuthSettings({ disable_signup: false })).toBeNull();
  });
});

describe("authAdvisories (SEC-APP-4 / SEC-APP-6 / SEC-APP-9 / SEC-APP-7)", () => {
  it("reminds about the per-IP anonymous limit and email abuse when those providers are on", () => {
    expect(authAdvisories({ anonymous: true, email: true, signupDisabled: false })).toEqual(["anonymous_ip_limit", "email_abuse", "otp_strength", "secure_email_change"]);
  });

  it("warns first that turning sign-ups off also refuses anonymous sign-ins", () => {
    expect(authAdvisories({ anonymous: true, email: true, signupDisabled: true })).toEqual(["signups_off", "anonymous_ip_limit", "email_abuse", "otp_strength", "secure_email_change"]);
  });

  it("says nothing about providers that are off", () => {
    expect(authAdvisories({ anonymous: false, email: false, signupDisabled: false })).toEqual([]);
    expect(authAdvisories({ anonymous: false, email: true, signupDisabled: true })).toEqual(["email_abuse", "otp_strength", "secure_email_change"]);
  });
});

describe("fetchAuthAdvisories", () => {
  it("calls the public settings endpoint with the anon key only", async () => {
    const doFetch = vi.fn(async () => json({ external: { anonymous_users: true, email: false }, disable_signup: false }));
    await expect(fetchAuthAdvisories(backend, doFetch as unknown as typeof fetch)).resolves.toEqual(["anonymous_ip_limit"]);
    expect(doFetch).toHaveBeenCalledWith(
      `${backend.url}/auth/v1/settings`,
      expect.objectContaining({ headers: { apikey: backend.anonKey, Accept: "application/json" }, credentials: "omit" }),
    );
  });

  it("yields no advisories on any failure (they are optional guidance)", async () => {
    await expect(fetchAuthAdvisories(backend, vi.fn(async () => json({}, 500)) as unknown as typeof fetch)).resolves.toEqual([]);
    await expect(fetchAuthAdvisories(backend, vi.fn(async () => new Response("nope", { status: 200 })) as unknown as typeof fetch)).resolves.toEqual([]);
    await expect(fetchAuthAdvisories(backend, vi.fn(async () => { throw new TypeError("offline"); }) as unknown as typeof fetch)).resolves.toEqual([]);
  });
});

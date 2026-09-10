// @vitest-environment node
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

// Mock fetch globally before any module imports
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

import * as jose from "jose";

import {
  generateGitHubAppJWT,
  getInstallationAccessToken,
  getInstallationOwner,
  resetInstallationTokenCache,
} from "../github-auth.js";

// ── Key fixtures (generated once for the entire suite) ────────────────────────
// jose.generateKeyPair must be called with { extractable: true } in a Node
// @vitest-environment node environment so that exportPKCS8 can read the key.

let pkcs8Pem: string;

beforeAll(async () => {
  const { privateKey } = await jose.generateKeyPair("RS256", { extractable: true });
  pkcs8Pem = await jose.exportPKCS8(privateKey);
});

beforeEach(() => {
  vi.clearAllMocks();
  // Installation tokens are cached process-wide; every case starts cold so it
  // controls whether a fetch happens.
  resetInstallationTokenCache();
});

// ── generateGitHubAppJWT: valid PKCS#8 key ────────────────────────────────────

describe("generateGitHubAppJWT: valid PKCS#8 key", () => {
  it("returns a JWT string with three dot-separated segments", async () => {
    const jwt = await generateGitHubAppJWT("app-123", pkcs8Pem);

    expect(typeof jwt).toBe("string");
    expect(jwt.split(".")).toHaveLength(3);
  });

  it("sets the issuer claim to the supplied appId", async () => {
    const appId = "my-github-app-42";
    const jwt = await generateGitHubAppJWT(appId, pkcs8Pem);

    const payload = jose.decodeJwt(jwt);
    expect(payload.iss).toBe(appId);
  });

  it("sets iat slightly in the past and exp ~10 min in the future", async () => {
    const before = Math.floor(Date.now() / 1000);
    const jwt = await generateGitHubAppJWT("app-id", pkcs8Pem);
    const after = Math.floor(Date.now() / 1000);

    const { iat, exp } = jose.decodeJwt(jwt);
    // iat is set to now - 60
    expect(iat).toBeGreaterThanOrEqual(before - 62);
    expect(iat).toBeLessThanOrEqual(after);
    // exp is set to now + 600
    expect(exp).toBeGreaterThanOrEqual(before + 598);
    expect(exp).toBeLessThanOrEqual(after + 602);
  });

  it("normalizes \\\\n-escaped newlines in the PEM key string", async () => {
    const escaped = pkcs8Pem.replace(/\n/g, "\\n");
    const jwt = await generateGitHubAppJWT("app-escaped", escaped);

    expect(typeof jwt).toBe("string");
    expect(jwt.split(".")).toHaveLength(3);
  });

  it("strips surrounding double-quotes from the PEM key string", async () => {
    const quoted = `"${pkcs8Pem}"`;
    const jwt = await generateGitHubAppJWT("app-quoted", quoted);

    expect(typeof jwt).toBe("string");
    expect(jwt.split(".")).toHaveLength(3);
  });
});

// ── generateGitHubAppJWT: invalid key types ───────────────────────────────────

describe("generateGitHubAppJWT: invalid key types", () => {
  it("throws when key is an OpenSSH key", async () => {
    const opensshPem =
      "-----BEGIN OPENSSH PRIVATE KEY-----\nfakedata\n-----END OPENSSH PRIVATE KEY-----";
    await expect(generateGitHubAppJWT("app-id", opensshPem)).rejects.toThrow(/OpenSSH/);
  });

  it("throws when key is an encrypted PKCS#8 key", async () => {
    const encryptedPem =
      "-----BEGIN ENCRYPTED PRIVATE KEY-----\nfakedata\n-----END ENCRYPTED PRIVATE KEY-----";
    await expect(generateGitHubAppJWT("app-id", encryptedPem)).rejects.toThrow(/encrypted/i);
  });

  it("throws when key has an unrecognized PEM header", async () => {
    const weirdPem =
      "-----BEGIN CERTIFICATE-----\nfakedata\n-----END CERTIFICATE-----";
    await expect(generateGitHubAppJWT("app-id", weirdPem)).rejects.toThrow(
      /not a PEM private key/i,
    );
  });

  it("throws when key is empty", async () => {
    await expect(generateGitHubAppJWT("app-id", "")).rejects.toThrow(
      /Missing GITHUB_APP_PRIVATE_KEY/,
    );
  });

  it("throws when key is whitespace only", async () => {
    await expect(generateGitHubAppJWT("app-id", "   \n  ")).rejects.toThrow(
      /Missing GITHUB_APP_PRIVATE_KEY/,
    );
  });

  it("throws with a parse error when PKCS#8 PEM contains invalid base64", async () => {
    const badPem =
      "-----BEGIN PRIVATE KEY-----\nNOT_VALID_BASE64!!!\n-----END PRIVATE KEY-----";
    await expect(generateGitHubAppJWT("app-id", badPem)).rejects.toThrow(/could not be parsed/i);
  });
});

// ── generateGitHubAppJWT: PKCS#1 RSA private key ─────────────────────────────

describe("generateGitHubAppJWT: PKCS#1 RSA private key (BEGIN RSA PRIVATE KEY)", () => {
  it("detects PKCS#1 header and attempts PKCS#8 conversion (fails on fake body)", async () => {
    // Swap only the header line so the PKCS#1 branch fires. The body bytes are
    // PKCS#8, not real PKCS#1, so importPKCS8 will fail after conversion —
    // confirming we entered the conversion code path (error is "could not be
    // parsed", not "not a PEM private key").
    const fakePkcs1Pem = pkcs8Pem
      .replace("-----BEGIN PRIVATE KEY-----", "-----BEGIN RSA PRIVATE KEY-----")
      .replace("-----END PRIVATE KEY-----", "-----END RSA PRIVATE KEY-----");

    await expect(generateGitHubAppJWT("app-id", fakePkcs1Pem)).rejects.toThrow(
      /could not be parsed/i,
    );
  });
});

// ── getInstallationAccessToken ────────────────────────────────────────────────

describe("getInstallationAccessToken: success path", () => {
  it("returns the token from the GitHub API response", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({ token: "ghs_install_token", expires_at: "2099-01-01" }),
    } as unknown as Response);

    const token = await getInstallationAccessToken("app-1", pkcs8Pem, "install-1");

    expect(token).toBe("ghs_install_token");
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toContain("/app/installations/install-1/access_tokens");
  });
});

describe("getInstallationAccessToken: API error", () => {
  it("throws when the GitHub API returns a non-ok response", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      statusText: "Unauthorized",
      json: () => Promise.resolve({ message: "Bad credentials" }),
    } as unknown as Response);

    await expect(
      getInstallationAccessToken("app-1", pkcs8Pem, "install-1"),
    ).rejects.toThrow(/Bad credentials/);
  });

  it("throws with statusText when the API error body cannot be parsed", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      statusText: "Internal Server Error",
      json: () => Promise.reject(new Error("not json")),
    } as unknown as Response);

    await expect(
      getInstallationAccessToken("app-1", pkcs8Pem, "install-1"),
    ).rejects.toThrow(/Internal Server Error/);
  });
});

// ── getInstallationAccessToken: caching ───────────────────────────────────────

describe("getInstallationAccessToken: token cache", () => {
  function tokenResponse(token: string, expiresAt: Date) {
    return {
      ok: true,
      json: () => Promise.resolve({ token, expires_at: expiresAt.toISOString() }),
    } as unknown as Response;
  }

  it("reuses a still-valid token instead of re-minting a JWT", async () => {
    const inAnHour = new Date(Date.now() + 60 * 60 * 1000);
    mockFetch.mockResolvedValueOnce(tokenResponse("ghs_cached", inAnHour));

    const first = await getInstallationAccessToken("app-1", pkcs8Pem, "install-1");
    const second = await getInstallationAccessToken("app-1", pkcs8Pem, "install-1");

    expect(first).toBe("ghs_cached");
    expect(second).toBe("ghs_cached");
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it("keeps separate entries per app/installation pair", async () => {
    const inAnHour = new Date(Date.now() + 60 * 60 * 1000);
    mockFetch
      .mockResolvedValueOnce(tokenResponse("ghs_one", inAnHour))
      .mockResolvedValueOnce(tokenResponse("ghs_two", inAnHour));

    const one = await getInstallationAccessToken("app-1", pkcs8Pem, "install-1");
    const two = await getInstallationAccessToken("app-1", pkcs8Pem, "install-2");

    expect(one).toBe("ghs_one");
    expect(two).toBe("ghs_two");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("re-mints inside the 5-minute refresh margin, before the token actually expires", async () => {
    const almostExpired = new Date(Date.now() + 60 * 1000);
    const inAnHour = new Date(Date.now() + 60 * 60 * 1000);
    mockFetch
      .mockResolvedValueOnce(tokenResponse("ghs_stale", almostExpired))
      .mockResolvedValueOnce(tokenResponse("ghs_fresh", inAnHour));

    expect(await getInstallationAccessToken("app-1", pkcs8Pem, "install-1")).toBe("ghs_stale");
    expect(await getInstallationAccessToken("app-1", pkcs8Pem, "install-1")).toBe("ghs_fresh");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("does not cache when the API omits a parseable expiry", async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ token: "ghs_no_expiry", expires_at: "whenever" }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ token: "ghs_no_expiry", expires_at: "whenever" }),
      } as unknown as Response);

    await getInstallationAccessToken("app-1", pkcs8Pem, "install-1");
    await getInstallationAccessToken("app-1", pkcs8Pem, "install-1");

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("does not leave a token behind after a failed refresh", async () => {
    const inAnHour = new Date(Date.now() + 60 * 60 * 1000);
    mockFetch
      .mockResolvedValueOnce(tokenResponse("ghs_first", inAnHour))
      .mockResolvedValueOnce({
        ok: false,
        statusText: "Unauthorized",
        json: () => Promise.resolve({ message: "Bad credentials" }),
      } as unknown as Response);

    await getInstallationAccessToken("app-1", pkcs8Pem, "install-1");
    resetInstallationTokenCache();

    await expect(
      getInstallationAccessToken("app-1", pkcs8Pem, "install-1"),
    ).rejects.toThrow(/Bad credentials/);
  });
});

// ── getInstallationOwner ──────────────────────────────────────────────────────

describe("getInstallationOwner: success path", () => {
  it("returns the owner login of the first repository", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          repositories: [{ owner: { login: "acme-org" } }],
        }),
    } as unknown as Response);

    const owner = await getInstallationOwner("ghs_token_abc");

    expect(owner).toBe("acme-org");
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url] = mockFetch.mock.calls[0] as [string];
    expect(url).toContain("/installation/repositories");
  });
});

describe("getInstallationOwner: error paths", () => {
  it("throws when the API returns a non-ok response", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({}),
    } as unknown as Response);

    await expect(getInstallationOwner("bad-token")).rejects.toThrow(/installation info/);
  });

  it("throws when the repositories array is empty", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ repositories: [] }),
    } as unknown as Response);

    await expect(getInstallationOwner("ghs_token")).rejects.toThrow(/No repositories found/);
  });
});

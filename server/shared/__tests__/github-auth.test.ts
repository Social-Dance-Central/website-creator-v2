// @vitest-environment node
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

// Mock fetch globally before any module imports
const mockFetch = vi.fn();
vi.stubGlobal("fetch", async (...args: unknown[]) => {
  const response = await mockFetch(...args) as Omit<Partial<Response>, "headers"> & { headers?: Headers | { get: (name: string) => string | null } };
  if (response instanceof Response) return response;
  const body = response.json ? await response.json().catch(() => ({})) : {};
  const status = response.status ?? (response.ok === false ? 400 : 200);
  return new Response(status === 204 ? null : JSON.stringify(body), { status, statusText: response.statusText, headers: response.headers instanceof Headers ? response.headers : { ...(response.headers?.get("retry-after") ? { "retry-after": response.headers.get("retry-after")! } : {}) } });
});

import * as jose from "jose";

import {
  clearGitHubTokenCache,
  generateGitHubAppJWT,
  getInstallationAccessToken,
  getInstallationOwner,
  getRepositoryVisibility,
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
  vi.useRealTimers();
  vi.clearAllMocks();
  clearGitHubTokenCache();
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

describe("getInstallationOwner: caching", () => {
  it("reuses the cached owner for the same token instead of refetching", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ repositories: [{ owner: { login: "acme-org" } }] }),
    } as unknown as Response);

    const first = await getInstallationOwner("ghs_cached_token");
    const second = await getInstallationOwner("ghs_cached_token");

    expect(first).toBe("acme-org");
    expect(second).toBe("acme-org");
    expect(mockFetch).toHaveBeenCalledOnce();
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

describe("getRepositoryVisibility", () => {
  it.each([
    [true, "private"],
    [false, "public"],
  ] as const)("maps private=%s to %s", async (isPrivate, expected) => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ private: isPrivate }),
    } as unknown as Response);

    await expect(getRepositoryVisibility("token", "owner", "repo name"))
      .resolves.toBe(expected);
    const [url, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/owner/repo%20name");
    expect((options.headers as Record<string, string>).Authorization).toBe("Bearer token");
  });

  it("returns missing only for a confirmed 404", async () => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ message: "Not Found" }),
    } as unknown as Response);

    const visibility = getRepositoryVisibility("token", "owner", "missing");
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(visibility).resolves.toBe("missing");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("retries one installation-propagation 404 before classifying the repository", async () => {
    vi.useFakeTimers();
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ message: "Not Found" }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ private: true }),
      } as unknown as Response);

    const visibility = getRepositoryVisibility("token", "owner", "new-private-repo");
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(visibility).resolves.toBe("private");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("rejects provider failures and malformed success responses", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: () => Promise.resolve({}),
    } as unknown as Response);
    await expect(getRepositoryVisibility("token", "owner", "repo"))
      .rejects.toThrow(/verify.*visibility/i);

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ visibility: "private" }),
    } as unknown as Response);
    await expect(getRepositoryVisibility("token", "owner", "repo"))
      .rejects.toThrow(/unexpected.*visibility/i);
  });
});

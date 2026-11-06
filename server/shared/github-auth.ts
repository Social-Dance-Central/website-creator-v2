/**
 * @file server/shared/github-auth.ts
 * @description GitHub App authentication utilities (shared by web + worker).
 * Ported from the v1 editor (`Social-Dance-Central/website-creator`, `server/lib/github-auth.ts`).
 */

import { createHash } from "node:crypto";
import { fetchWithRetry } from "./github-request.js";
import * as jose from "jose";
import { getLogger } from "./logger.js";

// =============================================================================
// GitHub API Response Types
// =============================================================================

interface GitHubInstallationToken {
  token: string;
  expires_at: string;
}


interface GitHubErrorResponse {
  message?: string;
}

export type GitHubRepositoryVisibility = "private" | "public" | "missing";

// =============================================================================
// PEM Utilities
// =============================================================================

function pemNormalize(pem: string): string {
  let out = pem.replace(/\r\n/g, "\n").replace(/\\n/g, "\n").trim();
  if (
    (out.startsWith('"') && out.endsWith('"')) ||
    (out.startsWith("'") && out.endsWith("'"))
  ) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

function pemToDer(pem: string): Uint8Array {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/g, "")
    .replace(/-----END [^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = Buffer.from(b64, "base64");
  return new Uint8Array(bin);
}

function derToPem(der: Uint8Array, headerLabel: string): string {
  const b64 = Buffer.from(der).toString("base64");
  const wrapped = b64.replace(/(.{64})/g, "$1\n").trim();
  return `-----BEGIN ${headerLabel}-----\n${wrapped}\n-----END ${headerLabel}-----`;
}

function asn1Len(len: number): Uint8Array {
  if (len < 0x80) return new Uint8Array([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function asn1(tag: number, content: Uint8Array): Uint8Array {
  const len = asn1Len(content.length);
  const out = new Uint8Array(1 + len.length + content.length);
  out[0] = tag;
  out.set(len, 1);
  out.set(content, 1 + len.length);
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

// Hand-builds the DER encoding of a PKCS#8 PrivateKeyInfo structure (RFC 5208
// section 5: PrivateKeyInfo ::= SEQUENCE { version, privateKeyAlgorithm,
// privateKey }) wrapping the given PKCS#1 RSAPrivateKey bytes. Do not
// "simplify" this byte surgery without re-verifying against RFC 5208 — subtle
// changes here corrupt the key silently.
function pkcs1DerToPkcs8Der(pkcs1Der: Uint8Array): Uint8Array {
  const version = asn1(0x02, new Uint8Array([0x00]));
  const rsaOid = asn1(
    0x06,
    new Uint8Array([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01])
  );
  const rsaNull = asn1(0x05, new Uint8Array([]));
  const algId = asn1(0x30, concatBytes(rsaOid, rsaNull));
  const privateKeyOctet = asn1(0x04, pkcs1Der);
  return asn1(0x30, concatBytes(version, algId, privateKeyOctet));
}

// =============================================================================
// GitHub App JWT Generation
// =============================================================================

export async function generateGitHubAppJWT(
  appId: string,
  privateKey: string
): Promise<string> {
  const pemKey = pemNormalize(privateKey);
  if (!pemKey) throw new Error("Missing GITHUB_APP_PRIVATE_KEY");

  const lines = pemKey.split("\n");
  const header = (lines[0] ?? "").trim();

  // debug, not info: these identify the key format and are pure noise on every
  // export in production logs. `header` itself is a fragment of the credential
  // (the PEM `-----BEGIN ... -----` line), so it is never interpolated into a
  // log — only its length, which is enough to spot a truncated/mangled value.
  getLogger().debug("importing private key for GitHub App JWT");
  getLogger().debug({ headerLength: header.length }, "private key header");

  if (header.includes("BEGIN OPENSSH PRIVATE KEY")) {
    throw new Error(
      "GITHUB_APP_PRIVATE_KEY looks like an OpenSSH key. Please use the GitHub App .pem private key (RSA) instead."
    );
  }

  if (header.includes("BEGIN ENCRYPTED PRIVATE KEY")) {
    throw new Error(
      "GITHUB_APP_PRIVATE_KEY is encrypted. GitHub App private keys must be unencrypted."
    );
  }

  if (!header.startsWith("-----BEGIN") || !header.includes("PRIVATE KEY")) {
    throw new Error(
      "GITHUB_APP_PRIVATE_KEY is not a PEM private key. Expected '-----BEGIN ... PRIVATE KEY-----'."
    );
  }

  let pkcs8Pem = pemKey;
  if (header.includes("BEGIN RSA PRIVATE KEY")) {
    getLogger().debug("detected PKCS#1 RSA private key; converting to PKCS#8");
    const pkcs1Der = pemToDer(pemKey);
    const pkcs8Der = pkcs1DerToPkcs8Der(pkcs1Der);
    pkcs8Pem = derToPem(pkcs8Der, "PRIVATE KEY");
  }

  try {
    const privateKeyObj = await jose.importPKCS8(pkcs8Pem, "RS256");

    const now = Math.floor(Date.now() / 1000);
    const jwt = await new jose.SignJWT({})
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuedAt(now - 60)
      .setExpirationTime(now + 600)
      .setIssuer(appId)
      .sign(privateKeyObj);

    getLogger().debug("GitHub App JWT generated successfully");
    return jwt;
  } catch (err) {
    getLogger().error({ err }, "failed to import private key");
    // Never interpolate `header` here — it's a fragment of the PEM credential.
    throw new Error(
      "GITHUB_APP_PRIVATE_KEY could not be parsed as PKCS#8."
    );
  }
}

// =============================================================================
// Installation Access Token
// =============================================================================

async function exchangeInstallationAccessToken(
  appId: string,
  privateKey: string,
  installationId: string
): Promise<GitHubInstallationToken> {
  const jwt = await generateGitHubAppJWT(appId, privateKey);

  const response = await fetchWithRetry(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    { method: "POST", headers: {
      Authorization: `Bearer ${jwt}`, Accept: "application/vnd.github.v3+json",
      "User-Agent": "SocialDanceCentral-Export",
    } }, "installation token", 15_000,
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
    getLogger().error({ err: error }, "failed to get installation token");
    throw new Error(
      `Failed to get GitHub installation token: ${error.message ?? response.statusText}`
    );
  }

  const data = await response.json() as GitHubInstallationToken;
  if (!data.token) throw new Error("GitHub returned no installation token");
  return data;
}

// =============================================================================
// Installation Owner
// =============================================================================

async function fetchInstallationOwner(token: string): Promise<string> {
  const response = await fetchWithRetry(
    "https://api.github.com/installation/repositories?per_page=1",
    { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.v3+json",
      "User-Agent": "SocialDanceCentral-Export" } }, "installation owner", 15_000,
  );

  if (!response.ok) {
    throw new Error("Failed to get installation info");
  }

  // A 200 response with an unexpected shape (error page behind a proxy, API
  // version drift) must not throw a raw TypeError from an unguarded index/
  // property access here — that would bubble past the check-repo route's
  // generic catch as an unhandled shape instead of the clean 503 it expects.
  // Parse as `unknown` so the runtime shape guards below are load-bearing.
  const data = await response.json() as unknown;
  const repositories = (data as { repositories?: unknown }).repositories;
  if (!Array.isArray(repositories)) {
    throw new Error("unexpected GitHub response: repositories is not an array");
  }
  const firstRepo = repositories[0] as { owner?: { login?: unknown } } | undefined;
  const login = firstRepo?.owner?.login;
  if (typeof login === "string") {
    return login;
  }

  throw new Error("No repositories found for this installation");
}

const installationTokens = new Map<string, { token: string; expiresAt: number }>();
const tokenRequests = new Map<string, Promise<string>>();

/** Same short-TTL keyed-by-token cache shape as the installation-token cache below. */
const installationOwners = new Map<string, { owner: string; expiresAt: number }>();
const ownerRequests = new Map<string, Promise<string>>();
const INSTALLATION_OWNER_TTL_MS = 5 * 60_000;

/** @internal test seam (tests reset the token cache). */
export function clearGitHubTokenCache(): void {
  installationTokens.clear();
  tokenRequests.clear();
  installationOwners.clear();
  ownerRequests.clear();
}

/**
 * The installation owner never changes for the life of an access token, so
 * a per-request GitHub API call here is pure waste — cache it, keyed by the
 * token itself, sharing concurrent lookups the same way
 * `getInstallationAccessToken` shares concurrent token exchanges.
 */
export async function getInstallationOwner(token: string): Promise<string> {
  const key = createHash("sha256").update(token).digest("hex");
  const cached = installationOwners.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.owner;
  const pending = ownerRequests.get(key);
  if (pending) return pending;
  if (ownerRequests.size >= 50) throw new Error("Too many installation-owner lookups");
  const request = fetchInstallationOwner(token).then(owner => {
    const oldest = installationOwners.keys().next().value;
    if (installationOwners.size >= 50 && oldest) installationOwners.delete(oldest);
    installationOwners.set(key, { owner, expiresAt: Date.now() + INSTALLATION_OWNER_TTL_MS });
    return owner;
  }).finally(() => ownerRequests.delete(key));
  ownerRequests.set(key, request);
  return request;
}

/**
 * Resolve the configured repository's visibility through the installation
 * token. Recovery exports contain unpublished Admin data, so callers must not
 * infer privacy from installation membership or a successful git clone.
 */
export async function getRepositoryVisibility(
  token: string,
  owner: string,
  repoName: string,
): Promise<GitHubRepositoryVisibility> {
  const request = () => fetchWithRetry(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "SocialDanceCentral-Export",
      },
    },
    "repository visibility",
    15_000,
  );
  let response = await request();
  // A newly-added private repository can briefly return 404 while a GitHub App
  // installation propagates. Retry that otherwise-permanent classification
  // once, then fail closed as genuinely missing.
  if (response.status === 404) {
    await new Promise<void>((resolve) => { setTimeout(resolve, 1_000); });
    response = await request();
  }
  if (response.status === 404) return "missing";
  if (!response.ok) throw new Error("Failed to verify GitHub repository visibility");

  const data = await response.json() as unknown;
  const isPrivate = (data as { private?: unknown }).private;
  if (typeof isPrivate !== "boolean") {
    throw new Error("Unexpected GitHub repository visibility response");
  }
  return isPrivate ? "private" : "public";
}

/** Share concurrent token exchanges and reuse only tokens with a minute of life left. */
export async function getInstallationAccessToken(appId: string, privateKey: string, installationId: string): Promise<string> {
  const key = createHash("sha256").update(JSON.stringify([appId, installationId, privateKey])).digest("hex");
  const cached = installationTokens.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  const pending = tokenRequests.get(key);
  if (pending) return pending;
  if (tokenRequests.size >= 50) throw new Error("Too many GitHub token exchanges");
  const request = exchangeInstallationAccessToken(appId, privateKey, installationId).then(data => {
    const expiresAt = Math.min(Date.parse(data.expires_at) - 60_000, Date.now() + 55 * 60_000);
    if (expiresAt > Date.now()) {
      const oldest = installationTokens.keys().next().value;
      if (installationTokens.size >= 50 && oldest) installationTokens.delete(oldest);
      installationTokens.set(key, { token: data.token, expiresAt });
    }
    return data.token;
  }).finally(() => tokenRequests.delete(key));
  tokenRequests.set(key, request);
  return request;
}

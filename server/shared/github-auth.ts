/**
 * @file server/shared/github-auth.ts
 * @description GitHub App authentication utilities (shared by web + worker).
 * Ported from oldeditor/server/lib/github-auth.ts.
 */

import * as jose from "jose";

// =============================================================================
// GitHub API Response Types
// =============================================================================

interface GitHubInstallationToken {
  token: string;
  expires_at: string;
}

interface GitHubRepository {
  owner: { login: string };
}

interface GitHubInstallationRepos {
  repositories: GitHubRepository[];
}

interface GitHubErrorResponse {
  message?: string;
}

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

  console.log("[github-auth] Importing private key for GitHub App JWT...");
  console.log("[github-auth] Private key header:", header);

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
    console.log("[github-auth] Detected PKCS#1 RSA private key; converting to PKCS#8...");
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

    console.log("[github-auth] GitHub App JWT generated successfully");
    return jwt;
  } catch (err) {
    console.error("[github-auth] Failed to import private key:", err);
    throw new Error(
      `GITHUB_APP_PRIVATE_KEY could not be parsed as PKCS#8. Header was: ${header}`
    );
  }
}

// =============================================================================
// Installation Access Token
// =============================================================================

export async function getInstallationAccessToken(
  appId: string,
  privateKey: string,
  installationId: string
): Promise<string> {
  const jwt = await generateGitHubAppJWT(appId, privateKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => { controller.abort(); }, 15_000);

  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/app/installations/${installationId}/access_tokens`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${jwt}`,
          Accept: "application/vnd.github.v3+json",
          "User-Agent": "SocialDanceCentral-Export",
        },
        signal: controller.signal,
      }
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
    console.error("[github-auth] Failed to get installation token:", error);
    throw new Error(
      `Failed to get GitHub installation token: ${error.message ?? response.statusText}`
    );
  }

  const data = await response.json() as GitHubInstallationToken;
  return data.token;
}

// =============================================================================
// Installation Owner
// =============================================================================

export async function getInstallationOwner(token: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => { controller.abort(); }, 15_000);

  let response: Response;
  try {
    response = await fetch(
      "https://api.github.com/installation/repositories?per_page=1",
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github.v3+json",
          "User-Agent": "SocialDanceCentral-Export",
        },
        signal: controller.signal,
      }
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error("Failed to get installation info");
  }

  const data = await response.json() as GitHubInstallationRepos;
  const firstRepo = data.repositories[0];
  if (firstRepo) {
    return firstRepo.owner.login;
  }

  throw new Error("No repositories found for this installation");
}

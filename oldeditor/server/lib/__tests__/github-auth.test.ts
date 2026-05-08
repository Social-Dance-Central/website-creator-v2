// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mock jose ───────────────────────────────────────────────────────────────

const mockSign = vi.fn().mockResolvedValue('mock-jwt-token');
const mockSetProtectedHeader = vi.fn().mockReturnThis();
const mockSetIssuedAt = vi.fn().mockReturnThis();
const mockSetExpirationTime = vi.fn().mockReturnThis();
const mockSetIssuer = vi.fn().mockReturnThis();

vi.mock('jose', () => {
  // Must use `function` keyword so vitest treats it as a constructor (supports `new`)
  function MockSignJWT() {
    return {
      setProtectedHeader: mockSetProtectedHeader,
      setIssuedAt: mockSetIssuedAt,
      setExpirationTime: mockSetExpirationTime,
      setIssuer: mockSetIssuer,
      sign: mockSign,
    };
  }
  return {
    importPKCS8: vi.fn().mockResolvedValue('mock-private-key'),
    SignJWT: MockSignJWT,
  };
});

import {
  pemNormalize,
  pemToDer,
  derToPem,
  asn1Len,
  asn1,
  concat,
  pkcs1DerToPkcs8Der,
  generateGitHubAppJWT,
  getInstallationAccessToken,
  getInstallationOwner,
} from '../github-auth';

// ── Helpers ─────────────────────────────────────────────────────────────────

const VALID_PKCS8_PEM = `-----BEGIN PRIVATE KEY-----
MIIBVQIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEA0Z3VS5JJcds3xf0G
-----END PRIVATE KEY-----`;

const VALID_PKCS1_PEM = `-----BEGIN RSA PRIVATE KEY-----
MIIBVQIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEA0Z3VS5JJcds3xf0G
-----END RSA PRIVATE KEY-----`;

// ── Tests ───────────────────────────────────────────────────────────────────

describe('github-auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── PEM Utilities ─────────────────────────────────────────────────────────

  describe('pemNormalize', () => {
    // 1
    it('trims whitespace and normalizes newlines', () => {
      expect(pemNormalize('  line1\r\nline2  ')).toBe('line1\nline2');
    });

    // 2
    it('removes surrounding double quotes', () => {
      expect(pemNormalize('"my-key"')).toBe('my-key');
    });

    // 3
    it('removes surrounding single quotes', () => {
      expect(pemNormalize("'my-key'")).toBe('my-key');
    });

    // 4
    it('handles \\n escape sequences', () => {
      expect(pemNormalize('line1\\nline2')).toBe('line1\nline2');
    });
  });

  describe('pemToDer', () => {
    // 5
    it('converts PEM to DER binary', () => {
      const pem = `-----BEGIN TEST KEY-----
AQIDBA==
-----END TEST KEY-----`;
      const der = pemToDer(pem);
      expect(der).toBeInstanceOf(Uint8Array);
      // base64 "AQIDBA==" decodes to [1, 2, 3, 4]
      expect(der).toEqual(new Uint8Array([1, 2, 3, 4]));
    });
  });

  describe('derToPem', () => {
    // 6
    it('converts DER to PEM with label', () => {
      const der = new Uint8Array([1, 2, 3, 4]);
      const pem = derToPem(der, 'PRIVATE KEY');
      expect(pem).toContain('-----BEGIN PRIVATE KEY-----');
      expect(pem).toContain('-----END PRIVATE KEY-----');
      // Round-trip: decode back to DER
      const decoded = pemToDer(pem);
      expect(decoded).toEqual(der);
    });
  });

  describe('asn1Len', () => {
    // 7
    it('encodes short lengths (< 128)', () => {
      expect(asn1Len(10)).toEqual(new Uint8Array([10]));
      expect(asn1Len(0)).toEqual(new Uint8Array([0]));
      expect(asn1Len(127)).toEqual(new Uint8Array([127]));
    });

    // 8
    it('encodes long lengths (>= 128)', () => {
      const result = asn1Len(200);
      expect(result.length).toBe(2);
      expect(result[0]).toBe(0x81); // 0x80 | 1
      expect(result[1]).toBe(200);

      const big = asn1Len(256);
      expect(big[0]).toBe(0x82); // 0x80 | 2
      expect(big[1]).toBe(1);
      expect(big[2]).toBe(0);
    });
  });

  describe('asn1', () => {
    // 9
    it('wraps content with tag and length', () => {
      const content = new Uint8Array([0xAA, 0xBB]);
      const result = asn1(0x30, content);
      expect(result[0]).toBe(0x30); // tag
      expect(result[1]).toBe(2);     // length
      expect(result[2]).toBe(0xAA);
      expect(result[3]).toBe(0xBB);
      expect(result.length).toBe(4);
    });
  });

  describe('concat', () => {
    // 10
    it('concatenates Uint8Arrays', () => {
      const a = new Uint8Array([1, 2]);
      const b = new Uint8Array([3, 4, 5]);
      expect(concat(a, b)).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
    });
  });

  describe('pkcs1DerToPkcs8Der', () => {
    // 11
    it('wraps PKCS1 in PKCS8 envelope', () => {
      const pkcs1 = new Uint8Array([0x30, 0x02, 0x01, 0x00]); // minimal SEQUENCE
      const pkcs8 = pkcs1DerToPkcs8Der(pkcs1);
      expect(pkcs8).toBeInstanceOf(Uint8Array);
      // Outer tag must be SEQUENCE (0x30)
      expect(pkcs8[0]).toBe(0x30);
      // Must be larger than the input (includes version, algId, octet wrapping)
      expect(pkcs8.length).toBeGreaterThan(pkcs1.length);
    });
  });

  // ── JWT Generation ────────────────────────────────────────────────────────

  describe('generateGitHubAppJWT', () => {
    // 12
    it('generates JWT with PKCS8 key', async () => {
      const jwt = await generateGitHubAppJWT('12345', VALID_PKCS8_PEM);
      expect(jwt).toBe('mock-jwt-token');

      const { importPKCS8 } = await import('jose');
      expect(importPKCS8).toHaveBeenCalledWith(
        expect.stringContaining('-----BEGIN PRIVATE KEY-----'),
        'RS256',
      );
      // SignJWT was constructed and chained — verify via the chain mocks
      expect(mockSetProtectedHeader).toHaveBeenCalledWith({ alg: 'RS256', typ: 'JWT' });
      expect(mockSetIssuer).toHaveBeenCalledWith('12345');
      expect(mockSign).toHaveBeenCalledWith('mock-private-key');
    });

    // 13
    it('throws on OpenSSH key', async () => {
      const opensshKey = `-----BEGIN OPENSSH PRIVATE KEY-----
somedata
-----END OPENSSH PRIVATE KEY-----`;
      await expect(generateGitHubAppJWT('12345', opensshKey)).rejects.toThrow(
        /OpenSSH key/,
      );
    });

    // 14
    it('throws on encrypted key', async () => {
      const encryptedKey = `-----BEGIN ENCRYPTED PRIVATE KEY-----
somedata
-----END ENCRYPTED PRIVATE KEY-----`;
      await expect(generateGitHubAppJWT('12345', encryptedKey)).rejects.toThrow(
        /encrypted/i,
      );
    });

    // 15
    it('converts PKCS1 to PKCS8 before signing', async () => {
      const jwt = await generateGitHubAppJWT('12345', VALID_PKCS1_PEM);
      expect(jwt).toBe('mock-jwt-token');

      const { importPKCS8 } = await import('jose');
      // Should have been called with a converted PKCS8 PEM (not RSA PRIVATE KEY)
      expect(importPKCS8).toHaveBeenCalledWith(
        expect.stringContaining('-----BEGIN PRIVATE KEY-----'),
        'RS256',
      );
    });

    // Coverage for line 119: empty key
    it('throws on empty private key', async () => {
      await expect(generateGitHubAppJWT('12345', '')).rejects.toThrow(
        /Missing GITHUB_APP_PRIVATE_KEY/,
      );
    });

    // Coverage for lines 143-147: not a PEM key
    it('throws on non-PEM key format', async () => {
      const nonPemKey = `some-random-string-that-is-not-a-pem-key`;
      await expect(generateGitHubAppJWT('12345', nonPemKey)).rejects.toThrow(
        /not a PEM private key/,
      );
    });

    // Coverage for lines 170-175: importPKCS8 throws
    it('throws descriptive error when importPKCS8 fails', async () => {
      const { importPKCS8 } = await import('jose');
      vi.mocked(importPKCS8).mockRejectedValueOnce(new Error('Invalid key data'));

      await expect(generateGitHubAppJWT('12345', VALID_PKCS8_PEM)).rejects.toThrow(
        /could not be parsed as PKCS#8/,
      );
    });
  });

  // ── Installation Access Token ─────────────────────────────────────────────

  describe('getInstallationAccessToken', () => {
    let originalFetch: typeof globalThis.fetch;

    beforeEach(() => {
      originalFetch = globalThis.fetch;
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
    });

    // 16
    it('returns token on success', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ token: 'ghs_installation_token', expires_at: '2024-01-01T00:00:00Z' }),
      }) as unknown as typeof fetch;

      const token = await getInstallationAccessToken('12345', VALID_PKCS8_PEM, '67890');
      expect(token).toBe('ghs_installation_token');
      expect(globalThis.fetch).toHaveBeenCalledWith(
        'https://api.github.com/app/installations/67890/access_tokens',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // 17
    it('throws on failure', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        statusText: 'Unauthorized',
        json: vi.fn().mockResolvedValue({ message: 'Bad credentials' }),
      }) as unknown as typeof fetch;

      await expect(
        getInstallationAccessToken('12345', VALID_PKCS8_PEM, '67890'),
      ).rejects.toThrow(/Bad credentials/);
    });
  });

  // ── Installation Owner ────────────────────────────────────────────────────

  describe('getInstallationOwner', () => {
    let originalFetch: typeof globalThis.fetch;

    beforeEach(() => {
      originalFetch = globalThis.fetch;
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
    });

    // 18
    it('returns owner login', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({
          repositories: [{ owner: { login: 'dance-org' } }],
        }),
      }) as unknown as typeof fetch;

      const owner = await getInstallationOwner('token-abc');
      expect(owner).toBe('dance-org');
    });

    // 19
    it('throws when no repos', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ repositories: [] }),
      }) as unknown as typeof fetch;

      await expect(getInstallationOwner('token-abc')).rejects.toThrow(
        /No repositories found/,
      );
    });

    // Coverage for lines 229-230: response not ok
    it('throws when response is not ok', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        statusText: 'Forbidden',
        json: vi.fn().mockResolvedValue({ message: 'Bad token' }),
      }) as unknown as typeof fetch;

      await expect(getInstallationOwner('bad-token')).rejects.toThrow(
        /Failed to get installation info/,
      );
    });

    // Coverage: getInstallationAccessToken with json parse failure
    it('throws with statusText when json() fails on error response', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        statusText: 'Unauthorized',
        json: vi.fn().mockRejectedValue(new Error('JSON parse error')),
      }) as unknown as typeof fetch;

      await expect(
        getInstallationAccessToken('12345', VALID_PKCS8_PEM, '67890'),
      ).rejects.toThrow(/Unauthorized/);
    });
  });
});

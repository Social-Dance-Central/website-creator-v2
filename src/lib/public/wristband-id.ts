/**
 * @file wristband-id.ts
 * @description The wristband id contract shared by the QR codes printed on
 * festival wristbands, the public profile URL they open and the management
 * scanner that reads them. Export-safe and import-free: the published app, the
 * exported server.js (which mirrors the pattern) and the editor all use it.
 *
 * Format: 8 characters of Crockford base32 (digits + uppercase letters without
 * I, L, O and U), the last one a check character. The reduced alphabet keeps
 * ids unambiguous when read aloud or typed, and uppercase letters let the whole
 * QR payload (`HTTPS://SOCIAL.EXAMPLE.COM/7K3M9QX2`) use the QR *alphanumeric*
 * mode: ~45% fewer modules than byte mode, so the code is bigger per module and
 * decodes faster under poor light and from farther away.
 *
 * The same text is both a link and a key: a phone camera opens the public
 * profile page, the management app extracts just the id (`parseWristbandScan`).
 */

/** Crockford base32: digits then letters, skipping I, L, O and U. */
export const WRISTBAND_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const WRISTBAND_ID_LENGTH = 8;

/**
 * A canonical id: exactly 8 alphabet characters. Mirrored by the `attendees`
 * check constraint in supabase-app/migrations and by the profile route in the
 * exported server.js; change all three together.
 */
export const WRISTBAND_ID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/** Odd weights (coprime with 32) so every single-character substitution changes the check character. */
const CHECK_WEIGHTS = [1, 3, 5, 7, 9, 11, 13] as const;

/** The check character for the first 7 characters of an id (both canonical). */
export function wristbandCheckChar(body: string): string {
  if (body.length !== WRISTBAND_ID_LENGTH - 1) throw new Error("wristband id body must be 7 characters");
  let sum = 0;
  for (let i = 0; i < body.length; i += 1) {
    const char = body.charAt(i);
    const value = WRISTBAND_ALPHABET.indexOf(char);
    if (value < 0) throw new Error(`invalid wristband character: ${char}`);
    sum += value * (CHECK_WEIGHTS[i] as number);
  }
  return WRISTBAND_ALPHABET.charAt(sum % 32);
}

/**
 * Canonicalise human or scanner input: trims, drops spaces and hyphens,
 * uppercases and applies Crockford's decoding aliases (I and L read as 1, O as
 * 0). Returns null unless the result is a well-formed id with a valid check
 * character — a mistyped code is refused here rather than looked up.
 */
export function normalizeWristbandId(raw: string): string | null {
  const id = raw
    .trim()
    .replace(/[\s-]+/g, "")
    .toUpperCase()
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
  if (!WRISTBAND_ID_PATTERN.test(id)) return null;
  if (wristbandCheckChar(id.slice(0, -1)) !== id.charAt(id.length - 1)) return null;
  return id;
}

export function isWristbandId(raw: string): boolean {
  return normalizeWristbandId(raw) !== null;
}

/**
 * A fresh random id (7 random characters + check). 35 random bits: plenty for
 * one festival's wristbands, and unguessable enough that the public profile
 * endpoint cannot be enumerated in practice (it is rate-limited as well).
 * `randomBytes` defaults to the Web Crypto API (browsers and Node 20+).
 */
export function generateWristbandId(randomBytes: (length: number) => Uint8Array = defaultRandomBytes): string {
  const bytes = randomBytes(WRISTBAND_ID_LENGTH - 1);
  let body = "";
  for (let i = 0; i < WRISTBAND_ID_LENGTH - 1; i += 1) body += WRISTBAND_ALPHABET.charAt((bytes[i] ?? 0) % 32);
  return body + wristbandCheckChar(body);
}

function defaultRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export interface WristbandScan {
  /** Canonical id. */
  id: string;
  /** Whether the QR carried a profile link or a bare code. */
  kind: "url" | "code";
  /** Lower-case host of the link, for `kind: "url"`. */
  host?: string;
}

export interface ParseWristbandScanOptions {
  /**
   * When set, links are only accepted from these hosts (case-insensitive, no
   * port). Bare codes are always accepted. Leave unset to accept any link whose
   * path is an id — the lookup decides whether it belongs to this festival.
   */
  hosts?: readonly string[];
}

/**
 * Extract the wristband id from whatever a QR code (or a typed box) produced:
 * the profile link in any case (`https://social.example.com/7K3M9QX2`,
 * `HTTPS://SOCIAL.EXAMPLE.COM/7K3M9QX2/`, optionally `/w/<id>`, with query or
 * hash ignored) or a bare code. Null for anything else, including a link whose
 * check character does not match.
 */
export function parseWristbandScan(text: string, options: ParseWristbandScanOptions = {}): WristbandScan | null {
  const value = text.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase();
    if (options.hosts && !options.hosts.some((h) => h.toLowerCase() === host)) return null;
    const segments = url.pathname.split("/").filter(Boolean);
    const candidate = segments.length === 1 ? segments[0] : segments.length === 2 && segments[0]?.toLowerCase() === "w" ? segments[1] : undefined;
    if (!candidate) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(candidate);
    } catch {
      return null;
    }
    const id = normalizeWristbandId(decoded);
    return id ? { id, kind: "url", host } : null;
  }
  // Only a code: refuse anything with other URL-ish structure (mailto:, tel:, paths).
  if (/[/:?#@]/.test(value)) return null;
  const id = normalizeWristbandId(value);
  return id ? { id, kind: "code" } : null;
}

/** The public profile path for an id (`/7K3M9QX2`). */
export function wristbandProfilePath(id: string): string {
  return `/${id}`;
}

/**
 * The text to encode in a wristband's QR code: the profile link, fully
 * uppercase so it fits the QR alphanumeric character set (see the file header).
 * `origin` is the app's origin (`https://social.example.com`). Hosts and schemes
 * are case-insensitive, and the profile route accepts the id in any case.
 */
export function wristbandQrText(origin: string, id: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}${wristbandProfilePath(id)}`.toUpperCase();
}

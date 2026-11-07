/**
 * @file pass-qr.ts
 * @description The festival pass QR code (festival schema 14+): the attendee's account shows
 * their desk code (`attendees.ref`, 7 Crockford base32 characters) as a QR code; the
 * `/manage` scanner reads it to open that person at once (then their wristband is scanned).
 * The text is `PASS:<ref>` in upper case, so the QR stays in alphanumeric mode (small and
 * fast to scan) and never looks like a wristband code (8 characters) or a link. The code is
 * no secret: it only opens the person for festival staff, like showing a ticket. Export-safe.
 */

export const PASS_QR_PREFIX = "PASS:";

/** What the pass QR encodes for a desk code. */
export function passQrText(ref: string): string {
  return PASS_QR_PREFIX + ref.toUpperCase();
}

/**
 * The desk code in a scanned or typed pass QR (`PASS:K7QX3M9`, any case, spaces or hyphens,
 * Crockford's I/L → 1 and O → 0), or null for anything else.
 */
export function parsePassScan(text: string): string | null {
  const value = text.trim().toUpperCase();
  if (!value.startsWith(PASS_QR_PREFIX)) return null;
  const ref = value.slice(PASS_QR_PREFIX.length).replace(/[\s-]+/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
  return /^[0-9A-HJKMNP-TV-Z]{7}$/.test(ref) ? ref : null;
}

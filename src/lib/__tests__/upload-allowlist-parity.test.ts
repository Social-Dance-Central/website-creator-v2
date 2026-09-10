/**
 * @file upload-allowlist-parity.test.ts
 * @description Guard that the client's file-type allow-list
 * (`ALLOWED_FILE_TYPES` in src/lib/media-upload.ts, which also drives the
 * Downloads-section file picker's `accept` attribute) and the server's
 * presign allow-list (`ALLOWED_CONTENT_TYPES` in
 * server/web/routes/media.ts) stay in sync.
 *
 * Without this, a type the client's picker/guard lets through can still 400
 * at `/api/v1/upload-url` — this is exactly how uploading a .zip/.docx/.txt
 * via the Downloads section broke (RD-C2): the client offered/allowed those
 * types, the server's enum didn't, and the upload failed after the picker
 * already accepted the file.
 *
 * `src/` cannot import `server/` (module-boundary lint), so this reads
 * server/web/routes/media.ts as text (no server bundle required) and extracts
 * the `ALLOWED_CONTENT_TYPES` array literal via regex — the same
 * text-parsing approach as section-type-sql-parity.test.ts.
 *
 * The assertion is one-directional and svg-aware: every non-svg client type
 * must also be server-allowed. `image/svg+xml` is EXCLUDED on purpose — SVG
 * never goes through this presign path; it's routed to `/upload-svg`'s
 * sanitizer instead (see server/shared/r2-media.ts, which hard-refuses any
 * "svg" content type on the presign path). The server is allowed to carry
 * extra types the client doesn't offer.
 */
import { describe, expect, it } from "vitest";

import { ALLOWED_FILE_TYPES } from "@/lib/media-upload";

const ROUTE_SOURCES = import.meta.glob("../../../server/web/routes/media.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});

function readServerAllowedContentTypes(): string[] {
  const [source] = Object.values(ROUTE_SOURCES) as [string];
  if (!source) throw new Error("Could not read server/web/routes/media.ts");

  const match = /ALLOWED_CONTENT_TYPES\s*=\s*\[([^\]]*)\]/.exec(source);
  if (!match) throw new Error("Could not find ALLOWED_CONTENT_TYPES in server/web/routes/media.ts");

  return [...match[1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
}

describe("upload allow-list parity: client ⇔ server presign", () => {
  const serverTypes = readServerAllowedContentTypes();

  it("parses a non-trivial server allow-list", () => {
    expect(serverTypes.length).toBeGreaterThan(10);
  });

  it("does not allow image/svg+xml on the presign path", () => {
    // SVG must stay off this list — it's routed to the sanitized /upload-svg
    // endpoint instead. Adding it here would let unsanitized SVG through.
    expect(serverTypes).not.toContain("image/svg+xml");
  });

  it("server presign allow-list covers every non-svg client-allowed type", () => {
    const clientTypes = [...ALLOWED_FILE_TYPES].filter((t) => t !== "image/svg+xml");
    const missing = clientTypes.filter((t) => !serverTypes.includes(t));
    expect(
      missing,
      `Add to ALLOWED_CONTENT_TYPES in server/web/routes/media.ts: ${missing.join(", ")}`,
    ).toEqual([]);
  });
});

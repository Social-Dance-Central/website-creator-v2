// @vitest-environment node
/**
 * JSON-LD field-list parity gate (audit finding M4 — "export live-vs-static
 * parity is route-table-only").
 *
 * export-route-parity.test.ts only diffs `<Route path=…>` strings; it cannot
 * catch a page-field divergence inside a hand-duplicated function BODY, such
 * as `generateJsonLdSchemas` (server/worker/templates/scaffold.ts) — a
 * self-described mirror of the canonical `buildSchemaOrgSchemas`
 * (src/lib/public/schema-org.ts) kept in the worker because server-side tsc
 * (tsconfig.server.check.json, no `@/*` path alias) cannot import across the
 * server/src boundary — the exact constraint business-type-parity.test.ts
 * already documents for the BUSINESS_TYPE_TO_SCHEMA/EVENT_BUSINESS_TYPES
 * slice of this same pair of functions.
 *
 * This test parses `page.<field>` / `pageData.<field>` accesses out of both
 * function bodies as RAW TEXT (same technique export-route-parity.test.ts
 * uses on src/App.tsx, for the same cross-boundary reason) and asserts the
 * two field sets match, modulo a short, commented exception list below. A
 * newly-added field read by one side and forgotten on the other fails this
 * test with the offending field name in the message.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const schemaOrgSrc = readFileSync(join(process.cwd(), "src/lib/public/schema-org.ts"), "utf8");
const scaffoldSrc = readFileSync(
  join(process.cwd(), "server/worker/templates/scaffold.ts"),
  "utf8",
);

/** Substring between two markers (start inclusive, end exclusive). */
function sliceBetween(src: string, startMarker: string, endMarker: string): string {
  const start = src.indexOf(startMarker);
  if (start === -1) throw new Error(`start marker not found: ${startMarker}`);
  const end = src.indexOf(endMarker, start);
  if (end === -1) throw new Error(`end marker not found: ${endMarker}`);
  return src.slice(start, end);
}

/** `object.field` accesses within a source slice, as a field-name set. */
function fieldAccesses(src: string, objectName: "page" | "pageData"): Set<string> {
  // Literal regex (not a dynamically-built one) captures both object names; we
  // then filter by the requested one. Keeps the security/detect-non-literal-regexp
  // lint rule happy and mirrors the sibling parity test's literal-regex style.
  const re = /\b(page|pageData)\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
  const out = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    if (m[1] === objectName && m[2]) out.add(m[2]);
  }
  return out;
}

const liveBody = sliceBetween(
  schemaOrgSrc,
  "export function buildSchemaOrgSchemas(",
  "export function getOgLocale(",
);
const exportBody = sliceBetween(
  scaffoldSrc,
  "function generateJsonLdSchemas(",
  "// ── Crawler noscript fallback",
);

const liveFields = fieldAccesses(liveBody, "page");
const exportFields = fieldAccesses(exportBody, "pageData");

/**
 * Fields the live builder reads via `page.<field>` that `generateJsonLdSchemas`
 * has no equivalent for. Tracked gap (audit finding M4): `sections` drives
 * `buildFaqSchema`'s FAQPage block, which the export mirror never emits. Real
 * per-route output for every prerendered route is unaffected — the export
 * build splices in the SHARED, authoritative `buildRouteHead`/schema-org.ts
 * output via the ROUTE_HEAD marker (see `ENTRY_SERVER_TSX` in scaffold.ts);
 * `generateJsonLdSchemas` only backs the pre-prerender/non-prerendered shell.
 * Remove an entry here only once `generateJsonLdSchemas` is updated to match.
 */
const KNOWN_LIVE_ONLY_FIELDS = new Set<string>(["sections"]);

/**
 * Fields `generateJsonLdSchemas` reads via `pageData.<field>` with no matching
 * `page.<field>` access inside `buildSchemaOrgSchemas` itself: `logo` is not a
 * `Page` field the live builder reads directly — callers resolve it
 * (`page.logo ?? SDC_DEFAULTS.logo` in route-head.ts) and pass it in as the
 * `logo` prop. Both ultimately trace back to the same `Page.logo` field.
 */
const CALLER_RESOLVED_EXPORT_FIELDS = new Set<string>(["logo"]);

describe("export JSON-LD field parity with the live schema-org builder (M4)", () => {
  it("parses a non-empty field set from both sources (guards the regex itself)", () => {
    expect(liveFields.size).toBeGreaterThan(0);
    expect(exportFields.size).toBeGreaterThan(0);
  });

  it("every field the export JSON-LD reads is backed by a live page field", () => {
    const unexpected = [...exportFields].filter(
      (f) => !liveFields.has(f) && !CALLER_RESOLVED_EXPORT_FIELDS.has(f),
    );
    expect(
      unexpected,
      `generateJsonLdSchemas (scaffold.ts) reads pageData fields with no matching ` +
        `page.<field> access in buildSchemaOrgSchemas (schema-org.ts): ${unexpected.join(", ")}. ` +
        `If this is a real new field, mirror it on the live side too, or add it to ` +
        `CALLER_RESOLVED_EXPORT_FIELDS with a comment explaining the indirection.`,
    ).toEqual([]);
  });

  it("every live page field is mirrored by the export JSON-LD, modulo tracked gaps", () => {
    const missing = [...liveFields].filter(
      (f) => !exportFields.has(f) && !KNOWN_LIVE_ONLY_FIELDS.has(f),
    );
    expect(
      missing,
      `buildSchemaOrgSchemas (schema-org.ts) reads page fields that generateJsonLdSchemas ` +
        `(scaffold.ts) never touches: ${missing.join(", ")}. A section-field or i18n field ` +
        `added to the live JSON-LD builder must also be mirrored in the export's hand-copy, ` +
        `or explicitly added to KNOWN_LIVE_ONLY_FIELDS above with a reason.`,
    ).toEqual([]);
  });
});

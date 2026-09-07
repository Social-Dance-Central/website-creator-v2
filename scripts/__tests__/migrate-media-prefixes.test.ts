/**
 * Unit tests for the PURE helpers of the media-prefix migration script.
 *
 * Only pure/string/plan logic is exercised — no network, no Supabase, no R2.
 * `resolveFreeDestKey` is driven with an in-memory `exists` predicate so its
 * collision-avoidance branches are covered without touching R2.
 */
import { describe, it, expect } from "vitest";
import {
  escapeRegExp,
  extractMediaUrls,
  classifyKey,
  basenameOf,
  dirOf,
  shortHash,
  deriveNewKey,
  disambiguateKey,
  withCounter,
  buildMovePlan,
  isKeySharedByOtherPage,
  resolveFreeDestKey,
  orderedMappingEntries,
  rewriteJsonValue,
  rewriteStringValue,
  variantDeletionKeys,
  deletableOldKeys,
  encodeDeleteKeysB64,
  decodeDeleteKeysB64,
  partitionKeysBySharing,
  formatDeleteAfterRepublishBlock,
  parseArgs,
} from "../migrate-media-prefixes.ts";

const BASE = "https://media.socialdancecentral.com";
const TARGET = "a043a88c-0000-0000-0000-000000000000";
const FOREIGN = "f712f634-1111-1111-1111-111111111111";

describe("escapeRegExp", () => {
  it("escapes regex metacharacters", () => {
    expect(escapeRegExp("a.b+c")).toBe("a\\.b\\+c");
    expect(escapeRegExp(BASE)).toBe("https://media\\.socialdancecentral\\.com");
  });
});

describe("extractMediaUrls", () => {
  it("extracts + dedupes media URLs from a serialized blob, ignoring foreign origins", () => {
    const blob = JSON.stringify({
      hero: { image: `${BASE}/pages/${FOREIGN}/AFFICHE_academy.jpg` },
      dup: `${BASE}/pages/${FOREIGN}/AFFICHE_academy.jpg`,
      own: `${BASE}/pages/${TARGET}/hero.png`,
      other: "https://example.com/pages/x/nope.jpg",
    });
    const urls = extractMediaUrls(blob, BASE);
    expect(urls).toEqual([
      `${BASE}/pages/${FOREIGN}/AFFICHE_academy.jpg`,
      `${BASE}/pages/${TARGET}/hero.png`,
    ]);
  });

  it("stops the match at query strings and quotes", () => {
    const blob = `"${BASE}/uploads/logo.png?v=2"`;
    expect(extractMediaUrls(blob, BASE)).toEqual([`${BASE}/uploads/logo.png`]);
  });

  it("returns [] when no media URLs are present", () => {
    expect(extractMediaUrls("{}", BASE)).toEqual([]);
  });
});

describe("classifyKey", () => {
  it("marks the target page's own originals as own", () => {
    expect(classifyKey(`pages/${TARGET}/hero.jpg`, TARGET)).toBe("own");
  });
  it("marks generated variants as variant (never moved)", () => {
    expect(classifyKey(`pages/${FOREIGN}/hero.jpg__w600.webp`, TARGET)).toBe("variant");
    // A variant under the TARGET's own prefix is still 'variant', not 'own'.
    expect(classifyKey(`pages/${TARGET}/hero.jpg__w600.webp`, TARGET)).toBe("variant");
  });
  it("marks another page's originals and uploads/ as foreign", () => {
    expect(classifyKey(`pages/${FOREIGN}/hero.jpg`, TARGET)).toBe("foreign");
    expect(classifyKey("uploads/logo.png", TARGET)).toBe("foreign");
  });
});

describe("basenameOf / dirOf", () => {
  it("splits directory and basename", () => {
    expect(basenameOf(`pages/${FOREIGN}/a/b.jpg`)).toBe("b.jpg");
    expect(dirOf(`pages/${FOREIGN}/a/b.jpg`)).toBe(`pages/${FOREIGN}/a`);
    expect(basenameOf("bare.jpg")).toBe("bare.jpg");
    expect(dirOf("bare.jpg")).toBe("");
  });
});

describe("shortHash", () => {
  it("is deterministic and length-bounded", () => {
    const a = shortHash("pages/x");
    expect(a).toHaveLength(6);
    expect(a).toBe(shortHash("pages/x"));
    expect(a).not.toBe(shortHash("pages/y"));
  });
});

describe("deriveNewKey", () => {
  it("re-homes a foreign key under the target page's prefix", () => {
    expect(deriveNewKey(`pages/${FOREIGN}/AFFICHE_academy.jpg`, TARGET)).toBe(
      `pages/${TARGET}/AFFICHE_academy.jpg`,
    );
    expect(deriveNewKey("uploads/logo.png", TARGET)).toBe(`pages/${TARGET}/logo.png`);
  });
});

describe("disambiguateKey", () => {
  it("inserts a source-dir hash before the extension", () => {
    const src = `pages/${FOREIGN}/AFFICHE.jpg`;
    const newKey = `pages/${TARGET}/AFFICHE.jpg`;
    const hash = shortHash(`pages/${FOREIGN}`);
    expect(disambiguateKey(newKey, src)).toBe(`pages/${TARGET}/AFFICHE.${hash}.jpg`);
  });
  it("appends the hash when there is no extension", () => {
    const src = `pages/${FOREIGN}/README`;
    const newKey = `pages/${TARGET}/README`;
    const hash = shortHash(`pages/${FOREIGN}`);
    expect(disambiguateKey(newKey, src)).toBe(`pages/${TARGET}/README.${hash}`);
  });
});

describe("withCounter", () => {
  it("inserts a numeric suffix before the extension", () => {
    expect(withCounter(`pages/${TARGET}/a.jpg`, 2)).toBe(`pages/${TARGET}/a.2.jpg`);
    expect(withCounter(`pages/${TARGET}/a`, 3)).toBe(`pages/${TARGET}/a.3`);
  });
});

describe("buildMovePlan", () => {
  it("splits foreign originals from own/variant keys", () => {
    const plan = buildMovePlan(
      [
        `pages/${FOREIGN}/one.jpg`,
        `pages/${TARGET}/own.jpg`,
        `pages/${FOREIGN}/one.jpg__w600.webp`,
        "uploads/two.png",
      ],
      TARGET,
    );
    expect(plan.moves.map((m) => m.oldKey)).toEqual([
      `pages/${FOREIGN}/one.jpg`,
      "uploads/two.png",
    ]);
    expect(plan.moves[0]?.newKey).toBe(`pages/${TARGET}/one.jpg`);
    expect(plan.moves[0]?.disambiguated).toBe(false);
    expect(plan.skipped.map((s) => s.klass).sort()).toEqual(["own", "variant"]);
  });

  it("hash-disambiguates two foreign originals sharing a basename", () => {
    const a = `pages/${FOREIGN}/logo.png`;
    const b = `pages/9999/logo.png`;
    const plan = buildMovePlan([a, b], TARGET);
    expect(plan.moves[0]?.newKey).toBe(`pages/${TARGET}/logo.png`);
    expect(plan.moves[0]?.disambiguated).toBe(false);
    expect(plan.moves[1]?.disambiguated).toBe(true);
    expect(plan.moves[1]?.newKey).toBe(disambiguateKey(`pages/${TARGET}/logo.png`, b));
    // Distinct destinations — no clobber.
    expect(plan.moves[0]?.newKey).not.toBe(plan.moves[1]?.newKey);
  });
});

describe("isKeySharedByOtherPage", () => {
  it("detects a key referenced by another page", () => {
    const key = `pages/${FOREIGN}/shared.jpg`;
    const blobs = new Map<string, string>([
      ["p1", `${BASE}/${key}`],
      ["p2", "no media here"],
    ]);
    expect(isKeySharedByOtherPage(key, blobs)).toBe(true);
    expect(isKeySharedByOtherPage(`pages/${FOREIGN}/lonely.jpg`, blobs)).toBe(false);
  });
});

describe("resolveFreeDestKey", () => {
  const move = { oldKey: `pages/${FOREIGN}/a.jpg`, newKey: `pages/${TARGET}/a.jpg`, disambiguated: false };

  it("uses the plain destination when nothing is taken", async () => {
    const res = await resolveFreeDestKey(move, TARGET, new Set(), () => Promise.resolve(false));
    expect(res).toEqual({ newKey: `pages/${TARGET}/a.jpg`, disambiguated: false });
  });

  it("hash-disambiguates when the destination already exists in R2", async () => {
    const existing = new Set([`pages/${TARGET}/a.jpg`]);
    const res = await resolveFreeDestKey(move, TARGET, new Set(), (k) =>
      Promise.resolve(existing.has(k)),
    );
    expect(res.disambiguated).toBe(true);
    expect(res.newKey).toBe(disambiguateKey(`pages/${TARGET}/a.jpg`, move.oldKey));
  });

  it("never reuses a key already reserved by this run", async () => {
    const reserved = new Set([`pages/${TARGET}/a.jpg`]);
    const res = await resolveFreeDestKey(move, TARGET, reserved, () => Promise.resolve(false));
    expect(res.newKey).not.toBe(`pages/${TARGET}/a.jpg`);
    expect(reserved.has(res.newKey)).toBe(true);
  });

  it("falls back to a numeric suffix when both the plain and hashed keys are taken", async () => {
    const hashed = disambiguateKey(`pages/${TARGET}/a.jpg`, move.oldKey);
    const taken = new Set([`pages/${TARGET}/a.jpg`, hashed]);
    const res = await resolveFreeDestKey(move, TARGET, new Set(), (k) =>
      Promise.resolve(taken.has(k)),
    );
    expect(res.newKey).toBe(withCounter(hashed, 2));
    expect(res.disambiguated).toBe(true);
  });
});

describe("orderedMappingEntries", () => {
  it("orders entries by descending old-URL length", () => {
    const mapping = new Map<string, string>([
      ["short", "S"],
      ["a-much-longer-key", "L"],
      ["mid-length", "M"],
    ]);
    expect(orderedMappingEntries(mapping).map(([k]) => k)).toEqual([
      "a-much-longer-key",
      "mid-length",
      "short",
    ]);
  });
});

describe("rewriteJsonValue", () => {
  const OLD = `${BASE}/pages/${FOREIGN}/hero.jpg`;
  const NEW = `${BASE}/pages/${TARGET}/hero.jpg`;

  it("replaces the exact old→new URL and reports changed", () => {
    const value = { hero: { image: OLD }, unrelated: `${BASE}/pages/z/other.jpg` };
    const res = rewriteJsonValue(value, new Map([[OLD, NEW]]));
    expect(res.changed).toBe(true);
    expect(res.value).toEqual({
      hero: { image: NEW },
      unrelated: `${BASE}/pages/z/other.jpg`,
    });
  });

  it("reports unchanged when no mapping matches", () => {
    const value = { image: `${BASE}/pages/z/other.jpg` };
    const res = rewriteJsonValue(value, new Map([[OLD, NEW]]));
    expect(res.changed).toBe(false);
    expect(res.value).toBe(value);
  });

  it("does NOT mangle a variant URL of the original (longest-first ordering)", () => {
    // The original URL is a string PREFIX of its own variant URL. Rewriting the
    // original alone must leave the variant's suffix intact — and when BOTH are
    // mapped, the longer (variant) entry is applied first, so neither corrupts
    // the other.
    const variantOld = `${OLD}__w600.webp`;
    const variantNew = `${NEW}__w600.webp`;
    const value = { orig: OLD, variant: variantOld };

    // Only the original is mapped: the variant keeps its suffix, re-homed cleanly.
    const onlyOriginal = rewriteJsonValue(value, new Map([[OLD, NEW]]));
    expect(onlyOriginal.value).toEqual({ orig: NEW, variant: variantNew });

    // Both mapped, variant entry deliberately inserted AFTER the shorter one:
    // ordering must still apply the longer key first → clean result.
    const both = rewriteJsonValue(
      value,
      new Map([
        [OLD, NEW],
        [variantOld, variantNew],
      ]),
    );
    expect(both.value).toEqual({ orig: NEW, variant: variantNew });
  });
});

describe("rewriteStringValue", () => {
  const OLD = `${BASE}/pages/${FOREIGN}/og.jpg`;
  const NEW = `${BASE}/pages/${TARGET}/og.jpg`;

  it("replaces a text column holding exactly the old URL", () => {
    expect(rewriteStringValue(OLD, new Map([[OLD, NEW]]))).toEqual({
      value: NEW,
      changed: true,
    });
  });

  it("passes through null and non-matching strings", () => {
    expect(rewriteStringValue(null, new Map([[OLD, NEW]]))).toEqual({
      value: null,
      changed: false,
    });
    expect(rewriteStringValue("no match", new Map([[OLD, NEW]]))).toEqual({
      value: "no match",
      changed: false,
    });
  });

  it("does not let a prefix mapping corrupt a longer URL", () => {
    const variantOld = `${OLD}__w400.nl.webp`;
    const variantNew = `${NEW}__w400.nl.webp`;
    const res = rewriteStringValue(
      variantOld,
      new Map([
        [OLD, NEW],
        [variantOld, variantNew],
      ]),
    );
    expect(res.value).toBe(variantNew);
  });
});

describe("shared-check across all surfaces", () => {
  // The blob per page mirrors what buildOtherPageBlobs concatenates. A foreign
  // original referenced ONLY via another page's og_image_url, or ONLY via a
  // translation, must still classify as shared (never deletable).
  it("treats an og_image_url-only reference on another page as shared", () => {
    const key = `pages/${FOREIGN}/logo.png`;
    const blobs = new Map<string, string>([
      // p2's blob is the JSON of [settings, og_image_url, favicon_url].
      ["p2", JSON.stringify([{}, `${BASE}/${key}`, null])],
    ]);
    expect(isKeySharedByOtherPage(key, blobs)).toBe(true);
  });

  it("treats a translation-only reference on another page as shared", () => {
    const key = `pages/${FOREIGN}/banner.jpg`;
    const blobs = new Map<string, string>([
      // p3's blob includes a section_translations content JSON.
      ["p3", JSON.stringify({ heading: `<img src="${BASE}/${key}">` })],
    ]);
    expect(isKeySharedByOtherPage(key, blobs)).toBe(true);
  });
});

describe("variantDeletionKeys", () => {
  it("selects only the old original and its own variants — never a sibling prefix", () => {
    const oldKey = `pages/${TARGET}/hero.jpg`;
    const candidates = [
      oldKey, // the original
      `${oldKey}__w600.webp`, // its variant
      `${oldKey}__w400.nl.webp`, // its near-lossless variant
      `${oldKey}2.jpg`, // DISTINCT sibling whose name starts with oldKey
      `${oldKey}-copy.png`, // DISTINCT sibling
      `pages/${TARGET}/hero.jpgOTHER`, // distinct, shares the prefix but no "__w"
    ];
    expect(variantDeletionKeys(oldKey, candidates)).toEqual([
      oldKey,
      `${oldKey}__w600.webp`,
      `${oldKey}__w400.nl.webp`,
    ]);
  });

  it("returns just the original when there are no variants", () => {
    const oldKey = "uploads/logo.png";
    expect(variantDeletionKeys(oldKey, [oldKey])).toEqual([oldKey]);
  });
});

describe("deletableOldKeys", () => {
  it("selects exclusive (non-shared) migrated originals only", () => {
    // `resolved` never contains missing-source keys (those are skipped before
    // being pushed), so the only exclusion left to make here is `shared`.
    const resolved = [
      { oldKey: `pages/${FOREIGN}/exclusive-1.jpg`, shared: false },
      { oldKey: `pages/${FOREIGN}/shared-1.jpg`, shared: true },
      { oldKey: "uploads/exclusive-2.png", shared: false },
      { oldKey: `pages/9999/shared-2.jpg`, shared: true },
    ];
    expect(deletableOldKeys(resolved)).toEqual([
      `pages/${FOREIGN}/exclusive-1.jpg`,
      "uploads/exclusive-2.png",
    ]);
  });

  it("is empty when every migrated original is shared", () => {
    const resolved = [
      { oldKey: `pages/${FOREIGN}/a.jpg`, shared: true },
      { oldKey: `pages/${FOREIGN}/b.jpg`, shared: true },
    ];
    expect(deletableOldKeys(resolved)).toEqual([]);
  });
});

describe("delete-keys base64 round-trip", () => {
  it("encodes and decodes a key list losslessly", () => {
    const keys = [
      `pages/${FOREIGN}/AFFICHE_academy.jpg`,
      "uploads/logo.png",
      `pages/9999/banner.jpg`,
    ];
    const b64 = encodeDeleteKeysB64(keys);
    // Valid base64 (no raw JSON leaking through).
    expect(b64).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(decodeDeleteKeysB64(b64)).toEqual(keys);
  });

  it("round-trips an empty list", () => {
    expect(decodeDeleteKeysB64(encodeDeleteKeysB64([]))).toEqual([]);
  });

  it("rejects a payload that is not a JSON array of strings", () => {
    const notArray = Buffer.from(JSON.stringify({ nope: 1 }), "utf8").toString("base64");
    expect(() => decodeDeleteKeysB64(notArray)).toThrow(/array of strings/);
    const mixed = Buffer.from(JSON.stringify(["ok", 42]), "utf8").toString("base64");
    expect(() => decodeDeleteKeysB64(mixed)).toThrow(/array of strings/);
  });

  it("appears verbatim inside the DELETE-AFTER-REPUBLISH block", () => {
    const keys = [`pages/${FOREIGN}/x.jpg`];
    const block = formatDeleteAfterRepublishBlock(keys);
    expect(block).toContain("=== DELETE-AFTER-REPUBLISH ===");
    expect(block).toContain("=== END ===");
    expect(block).toContain(`BASE64: ${encodeDeleteKeysB64(keys)}`);
  });
});

describe("partitionKeysBySharing (deferred-delete safety re-check)", () => {
  it("refuses to delete a key still referenced by any page", () => {
    const live = `pages/${FOREIGN}/still-used.jpg`;
    const gone = `pages/${FOREIGN}/orphan.jpg`;
    // A fresh ALL-pages scan (nothing excluded). `live` appears in some page's
    // blob — e.g. because the site was never actually re-published — so it must
    // be KEPT, not deleted.
    const pageBlobs = new Map<string, string>([
      ["some-page", `${BASE}/${live}`],
      ["another-page", "unrelated content"],
    ]);
    const { safe, kept } = partitionKeysBySharing([live, gone], pageBlobs);
    expect(kept).toEqual([live]);
    expect(safe).toEqual([gone]);
  });

  it("treats everything as safe when no page references any candidate", () => {
    const keys = [`pages/${FOREIGN}/a.jpg`, `pages/${FOREIGN}/b.jpg`];
    const pageBlobs = new Map<string, string>([["p1", "no media at all"]]);
    const { safe, kept } = partitionKeysBySharing(keys, pageBlobs);
    expect(safe).toEqual(keys);
    expect(kept).toEqual([]);
  });
});

describe("parseArgs", () => {
  it("parses migrate mode with --page (dry-run default)", () => {
    expect(parseArgs(["--page", TARGET])).toEqual({
      mode: "migrate",
      pageId: TARGET,
      apply: false,
      skipDelete: false,
    });
  });

  it("parses --apply --skip-delete", () => {
    expect(parseArgs(["--page", TARGET, "--apply", "--skip-delete"])).toEqual({
      mode: "migrate",
      pageId: TARGET,
      apply: true,
      skipDelete: true,
    });
  });

  it("parses standalone delete mode without --page", () => {
    const b64 = encodeDeleteKeysB64([`pages/${FOREIGN}/a.jpg`]);
    expect(parseArgs(["--delete-keys-b64", b64, "--apply"])).toEqual({
      mode: "delete",
      keysB64: b64,
      apply: true,
    });
  });

  it("accepts --page=<id> and --delete-keys-b64=<b64> forms", () => {
    expect(parseArgs([`--page=${TARGET}`])).toMatchObject({ mode: "migrate", pageId: TARGET });
    expect(parseArgs(["--delete-keys-b64=abc"])).toMatchObject({
      mode: "delete",
      keysB64: "abc",
    });
  });

  it("returns null when neither --page nor --delete-keys-b64 is given", () => {
    expect(parseArgs(["--apply"])).toBeNull();
  });
});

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

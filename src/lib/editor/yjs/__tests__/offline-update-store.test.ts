import { describe, expect, it } from "vitest";

import {
  MAX_QUARANTINED_DOCUMENTS,
  QUARANTINE_RETENTION_MS,
  planQuarantineRetention,
} from "../offline-update-store";

function quarantined(documentKey: string, quarantinedAt: number, suffix = "latest") {
  return {
    update: new Uint8Array([quarantinedAt % 255]),
    authorityEpoch: 1,
    quarantineKey: `quarantine:${documentKey}:${suffix}`,
    documentKey,
    quarantinedAt,
  };
}

describe("planQuarantineRetention", () => {
  it("keeps only the newest draft per page and expires abandoned pages globally", () => {
    const now = 50_000_000_000;
    const currentOld = quarantined("current", now - QUARANTINE_RETENTION_MS - 1, "current");
    const oldOther = quarantined("old-other", now - QUARANTINE_RETENTION_MS - 1, "old");
    const olderSibling = quarantined("recent", now - 200, "older");
    const newestSibling = quarantined("recent", now - 100, "newest");

    const plan = planQuarantineRetention(
      [currentOld, oldOther, olderSibling, newestSibling],
      "current",
      now,
    );

    expect(plan.latestForRequestedDocument?.quarantineKey).toBe(currentOld.quarantineKey);
    expect(plan.deleteKeys).toEqual(expect.arrayContaining([
      oldOther.quarantineKey,
      olderSibling.quarantineKey,
    ]));
    expect(plan.deleteKeys).not.toContain(currentOld.quarantineKey);
    expect(plan.deleteKeys).not.toContain(newestSibling.quarantineKey);
  });

  it("caps retained quarantine records across pages while preserving the requested page", () => {
    const now = 50_000_000_000;
    const requested = quarantined("requested", now - 10_000, "requested");
    const others = Array.from({ length: MAX_QUARANTINED_DOCUMENTS + 5 }, (_, index) => (
      quarantined(`page-${String(index)}`, now - index, String(index))
    ));

    const plan = planQuarantineRetention([requested, ...others], "requested", now);

    expect(plan.latestForRequestedDocument?.quarantineKey).toBe(requested.quarantineKey);
    expect(plan.deleteKeys).not.toContain(requested.quarantineKey);
    expect(plan.deleteKeys).toHaveLength(others.length + 1 - MAX_QUARANTINED_DOCUMENTS);
  });
});

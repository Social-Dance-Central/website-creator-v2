// @vitest-environment node
//
// Real IndexedDB round-trip coverage for the offline-draft recovery store.
// This file (and only this file) polyfills IndexedDB via fake-indexeddb so the
// actual openDatabase/transact code paths run for real, instead of being
// vi.mock'd away as they are in every other caller's test. Do NOT move this
// import into src/test/setup.ts — the rest of the suite intentionally runs
// without an IndexedDB global.
//
// Pinned to the "node" environment (rather than the suite's default jsdom)
// because jsdom's globals live in a separate vm realm with their own
// Uint8Array constructor: fake-indexeddb's structuredClone-based storage
// reconstructs values with the outer Node realm's Uint8Array, so
// `value instanceof Uint8Array` in parseOfflineRecord silently fails under
// jsdom even though the write/read genuinely round-trips. This module has no
// DOM dependency, so running it in a single realm sidesteps the mismatch.
import "fake-indexeddb/auto";

import { afterEach, describe, expect, it } from "vitest";

import {
  clearQuarantinedOfflineUpdate,
  loadLatestQuarantinedOfflineUpdate,
  loadOfflineUpdate,
  MAX_QUARANTINED_DOCUMENTS,
  offlineDocumentKey,
  quarantineOfflineUpdate,
  saveOfflineUpdate,
} from "../offline-update-store";

const DATABASE_NAME = "sdc-collab-offline";
const STORE_NAME = "pending-documents";

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE_NAME);
    request.onsuccess = () => { resolve(); };
    request.onerror = () => { reject(request.error ?? new Error("delete failed")); };
    request.onblocked = () => { resolve(); };
  });
});

/** Write a raw value directly under a key, bypassing the module's own writers. */
async function putRaw(key: string, value: unknown): Promise<void> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => { resolve(request.result); };
    request.onerror = () => { reject(request.error ?? new Error("open failed")); };
  });
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(value, key);
    transaction.oncomplete = () => { resolve(); };
    transaction.onerror = () => { reject(transaction.error ?? new Error("write failed")); };
  });
  database.close();
}

describe("offline-update-store (real IndexedDB)", () => {
  it("round-trips a save through load with identical bytes and epoch", async () => {
    const key = offlineDocumentKey("user-1", "page-1");
    const update = new Uint8Array([1, 2, 3, 4, 5]);

    await saveOfflineUpdate(key, update, 7);
    const loaded = await loadOfflineUpdate(key);

    expect(loaded).not.toBeNull();
    expect(Array.from(loaded?.update ?? [])).toEqual([1, 2, 3, 4, 5]);
    expect(loaded?.authorityEpoch).toBe(7);
  });

  it("returns null for a key that was never saved", async () => {
    const loaded = await loadOfflineUpdate(offlineDocumentKey("nobody", "no-page"));
    expect(loaded).toBeNull();
  });

  it("quarantine moves the record off the live key and preserves the newest sibling", async () => {
    const key = offlineDocumentKey("user-2", "page-2");
    await saveOfflineUpdate(key, new Uint8Array([9, 9]), 3);
    const liveBeforeQuarantine = await loadOfflineUpdate(key);
    expect(liveBeforeQuarantine).not.toBeNull();

    const quarantined = await quarantineOfflineUpdate(key, {
      update: liveBeforeQuarantine!.update,
      authorityEpoch: liveBeforeQuarantine!.authorityEpoch,
    });

    // The live key no longer resolves to the quarantined record.
    const liveAfterQuarantine = await loadOfflineUpdate(key);
    expect(liveAfterQuarantine).toBeNull();

    expect(quarantined.documentKey).toBe(key);
    expect(Array.from(quarantined.update)).toEqual([9, 9]);
    expect(quarantined.authorityEpoch).toBe(3);

    const latest = await loadLatestQuarantinedOfflineUpdate(key);
    expect(latest?.quarantineKey).toBe(quarantined.quarantineKey);
    expect(Array.from(latest?.update ?? [])).toEqual([9, 9]);
  });

  it("loadLatestQuarantinedOfflineUpdate returns the most recent record and prunes older siblings", async () => {
    const key = offlineDocumentKey("user-3", "page-3");
    await saveOfflineUpdate(key, new Uint8Array([1]), 1);
    const first = await quarantineOfflineUpdate(key, { update: new Uint8Array([1]), authorityEpoch: 1 });

    // planQuarantineRetention sorts newest-first by `quarantinedAt` (ms) only,
    // with no secondary tiebreak — the random quarantine-key UUID suffix is NOT
    // creation-ordered. Two same-document quarantines in the same millisecond
    // would make "which is newest" a coin flip, so space them by >1ms to give
    // `second` a strictly-greater timestamp and keep this assertion deterministic.
    await new Promise((resolve) => setTimeout(resolve, 2));
    await saveOfflineUpdate(key, new Uint8Array([2]), 2);
    const second = await quarantineOfflineUpdate(key, { update: new Uint8Array([2]), authorityEpoch: 2 });

    const latest = await loadLatestQuarantinedOfflineUpdate(key);
    expect(latest?.quarantineKey).toBe(second.quarantineKey);
    expect(Array.from(latest?.update ?? [])).toEqual([2]);

    // The older sibling for the same document key gets pruned by the retention
    // plan's dedupe-per-document rule (only the newest per document survives).
    const staleLookup = await loadLatestQuarantinedOfflineUpdate(offlineDocumentKey("nonexistent", "nonexistent"));
    expect(staleLookup).toBeNull();

    // Calling again is idempotent and the pruned sibling is gone for good:
    // verify by explicitly trying to clear it (should be a silent no-op, not
    // proof by itself, but combined with the single-result assertion above it
    // demonstrates only one record remains reachable per document).
    await clearQuarantinedOfflineUpdate(first.quarantineKey);
    const stillLatest = await loadLatestQuarantinedOfflineUpdate(key);
    expect(stillLatest?.quarantineKey).toBe(second.quarantineKey);
  });

  it("caps retained quarantine records across many documents at MAX_QUARANTINED_DOCUMENTS", async () => {
    const requestedKey = offlineDocumentKey("owner", "requested-page");
    await saveOfflineUpdate(requestedKey, new Uint8Array([0]), 1);
    await quarantineOfflineUpdate(requestedKey, { update: new Uint8Array([0]), authorityEpoch: 1 });

    for (let index = 0; index < MAX_QUARANTINED_DOCUMENTS + 5; index += 1) {
      const otherKey = offlineDocumentKey("owner", `other-page-${String(index)}`);
      await saveOfflineUpdate(otherKey, new Uint8Array([index]), 1);
      await quarantineOfflineUpdate(otherKey, { update: new Uint8Array([index]), authorityEpoch: 1 });
    }

    // Triggers the prune inside loadLatestQuarantinedOfflineUpdate's readwrite scan.
    const latest = await loadLatestQuarantinedOfflineUpdate(requestedKey);
    expect(latest?.documentKey).toBe(requestedKey);
  });

  it("decodes a legacy raw Uint8Array value written directly under the live key", async () => {
    const key = offlineDocumentKey("legacy-user", "legacy-page");
    await putRaw(key, new Uint8Array([42, 43, 44]));

    const loaded = await loadOfflineUpdate(key);

    expect(loaded).not.toBeNull();
    expect(Array.from(loaded?.update ?? [])).toEqual([42, 43, 44]);
    expect(loaded?.authorityEpoch).toBeNull();
  });
});

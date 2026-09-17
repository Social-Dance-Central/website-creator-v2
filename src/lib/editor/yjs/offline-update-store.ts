/** Durable browser storage for unsent collaboration snapshots. */
const DATABASE_NAME = "sdc-collab-offline";
const STORE_NAME = "pending-documents";
const DATABASE_VERSION = 1;
export const OFFLINE_STORAGE_TIMEOUT_MS = 3_000;

export interface OfflineDocumentRecord {
  update: Uint8Array;
  /** Null only for a legacy record written before epoch fencing was introduced. */
  authorityEpoch: number | null;
}

export interface QuarantinedOfflineDocumentRecord extends OfflineDocumentRecord {
  quarantineKey: string;
  documentKey: string;
  quarantinedAt: number;
}

const operations = new Map<string, Promise<void>>();

function available(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new Error("Offline storage did not respond"));
    }, OFFLINE_STORAGE_TIMEOUT_MS);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Could not open offline storage"));
    };
  });
}

function run(key: string, operation: () => Promise<void>): Promise<void> {
  const next = (operations.get(key) ?? Promise.resolve()).catch(() => undefined).then(operation);
  operations.set(key, next);
  void next.finally(() => {
    if (operations.get(key) === next) operations.delete(key);
  }).catch(() => undefined);
  return next;
}

async function transact(mode: IDBTransactionMode, action: (store: IDBObjectStore) => void): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    let settled = false;
    const finish = (callback: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    const timer = setTimeout(() => {
      try { transaction.abort(); } catch { /* already inactive */ }
      finish(() => { reject(new Error("Offline storage did not respond")); });
    }, OFFLINE_STORAGE_TIMEOUT_MS);
    try {
      action(transaction.objectStore(STORE_NAME));
    } catch (error) {
      finish(() => { reject(error instanceof Error ? error : new Error(String(error))); });
      return;
    }
    transaction.oncomplete = () => { finish(resolve); };
    transaction.onerror = () => {
      finish(() => { reject(transaction.error ?? new Error("Offline storage failed")); });
    };
    transaction.onabort = () => {
      finish(() => { reject(transaction.error ?? new Error("Offline storage aborted")); });
    };
  }).finally(() => { database.close(); });
}

export function offlineDocumentKey(userId: string | undefined, pageId: string): string {
  return `${userId ?? "anonymous"}:${pageId}`;
}

export function saveOfflineUpdate(
  key: string,
  update: Uint8Array,
  authorityEpoch: number,
): Promise<void> {
  if (!available()) {
    return Promise.reject(new Error("Offline storage is unavailable in this browser"));
  }
  const copy = update.slice();
  return run(key, () => transact("readwrite", (store) => {
    store.put({ update: copy, authorityEpoch }, key);
  }));
}

export function clearOfflineUpdate(key: string): Promise<void> {
  if (!available()) return Promise.resolve();
  return run(key, () => transact("readwrite", (store) => { store.delete(key); }));
}

/**
 * Move an obsolete-generation draft away from the live per-page key in one
 * transaction. Later edits can safely reuse the live key without overwriting
 * the recovery copy.
 */
export function quarantineOfflineUpdate(
  key: string,
  record: OfflineDocumentRecord,
): Promise<QuarantinedOfflineDocumentRecord> {
  if (!available()) {
    return Promise.reject(new Error("Offline storage is unavailable in this browser"));
  }
  const quarantinedAt = Date.now();
  const suffix = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
  const quarantineKey = `quarantine:${key}:${String(quarantinedAt)}:${suffix}`;
  const quarantined: QuarantinedOfflineDocumentRecord = {
    update: record.update.slice(),
    authorityEpoch: record.authorityEpoch,
    quarantineKey,
    documentKey: key,
    quarantinedAt,
  };
  return run(key, () => transact("readwrite", (store) => {
    store.add(quarantined, quarantineKey);
    store.delete(key);
  })).then(() => quarantined);
}

/** Permanently remove one user-dismissed quarantine record. */
export function clearQuarantinedOfflineUpdate(quarantineKey: string): Promise<void> {
  if (!available()) return Promise.resolve();
  return run(quarantineKey, () => transact("readwrite", (store) => {
    store.delete(quarantineKey);
  }));
}

/** Decode both legacy raw snapshots and the current structured record shape. */
function parseOfflineRecord(value: unknown): OfflineDocumentRecord | null {
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    return {
      update: value instanceof Uint8Array ? value : new Uint8Array(value),
      authorityEpoch: null,
    };
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const update = record.update instanceof Uint8Array
      ? record.update
      : record.update instanceof ArrayBuffer
        ? new Uint8Array(record.update)
        : null;
    const authorityEpoch = typeof record.authorityEpoch === "number"
      ? record.authorityEpoch
      : null;
    return update ? { update, authorityEpoch } : null;
  }
  return null;
}

/** Return the newest separately preserved stale-generation draft for a page. */
export async function loadLatestQuarantinedOfflineUpdate(
  key: string,
): Promise<QuarantinedOfflineDocumentRecord | null> {
  if (!available()) return null;
  await (operations.get(key) ?? Promise.resolve()).catch(() => undefined);
  const database = await openDatabase();
  return new Promise<QuarantinedOfflineDocumentRecord | null>((resolve, reject) => {
    // Read-write lets this lookup prune obsolete quarantine siblings left by
    // older builds. One recoverable copy per account/page is sufficient.
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.getAll();
    let latest: QuarantinedOfflineDocumentRecord | null = null;
    let settled = false;
    const finish = (callback: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      database.close();
      callback();
    };
    const timer = setTimeout(() => {
      try { transaction.abort(); } catch { /* already inactive */ }
      finish(() => { reject(new Error("Offline quarantine read did not respond")); });
    }, OFFLINE_STORAGE_TIMEOUT_MS);
    request.onsuccess = () => {
      const matches = (request.result as unknown[]).flatMap((value) => {
        if (value === null || typeof value !== "object") return [];
        const raw = value as Record<string, unknown>;
        if (raw.documentKey !== key
            || typeof raw.quarantineKey !== "string"
            || typeof raw.quarantinedAt !== "number") return [];
        const parsed = parseOfflineRecord(value);
        return parsed ? [{
          ...parsed,
          quarantineKey: raw.quarantineKey,
          documentKey: key,
          quarantinedAt: raw.quarantinedAt,
        }] : [];
      });
      matches.sort((left, right) => right.quarantinedAt - left.quarantinedAt);
      latest = matches[0] ?? null;
      for (const obsolete of matches.slice(1)) store.delete(obsolete.quarantineKey);
    };
    request.onerror = () => { /* transaction.onerror supplies the failure */ };
    transaction.oncomplete = () => { finish(() => { resolve(latest); }); };
    transaction.onerror = () => {
      finish(() => { reject(transaction.error ?? new Error("Offline quarantine read failed")); });
    };
    transaction.onabort = () => {
      finish(() => { reject(transaction.error ?? new Error("Offline quarantine read aborted")); });
    };
  });
}

export async function loadOfflineUpdate(key: string): Promise<OfflineDocumentRecord | null> {
  if (!available()) return null;
  await (operations.get(key) ?? Promise.resolve()).catch(() => undefined);
  const database = await openDatabase();
  return new Promise<OfflineDocumentRecord | null>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(key);
    let result: OfflineDocumentRecord | null = null;
    let settled = false;
    const finish = (callback: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      database.close();
      callback();
    };
    const timer = setTimeout(() => {
      try { transaction.abort(); } catch { /* already inactive */ }
      finish(() => { reject(new Error("Offline storage read did not respond")); });
    }, OFFLINE_STORAGE_TIMEOUT_MS);
    request.onsuccess = () => {
      result = parseOfflineRecord(request.result);
    };
    request.onerror = () => { /* transaction.onerror supplies the failure */ };
    transaction.oncomplete = () => { finish(() => { resolve(result); }); };
    transaction.onerror = () => {
      finish(() => { reject(transaction.error ?? new Error("Offline storage read failed")); });
    };
    transaction.onabort = () => {
      finish(() => { reject(transaction.error ?? new Error("Offline storage read aborted")); });
    };
  });
}

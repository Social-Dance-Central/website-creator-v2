/** Durable browser storage for unsent collaboration snapshots. */
const DATABASE_NAME = "sdc-collab-offline";
const STORE_NAME = "pending-documents";
const DATABASE_VERSION = 1;

const operations = new Map<string, Promise<void>>();

function available(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => { resolve(request.result); };
    request.onerror = () => { reject(request.error ?? new Error("Could not open offline storage")); };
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
    action(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => { resolve(); };
    transaction.onerror = () => { reject(transaction.error ?? new Error("Offline storage failed")); };
    transaction.onabort = () => { reject(transaction.error ?? new Error("Offline storage aborted")); };
  }).finally(() => { database.close(); });
}

export function offlineDocumentKey(userId: string | undefined, pageId: string): string {
  return `${userId ?? "anonymous"}:${pageId}`;
}

export function saveOfflineUpdate(key: string, update: Uint8Array): Promise<void> {
  // Structurally impossible to persist (no IndexedDB — private mode / locked-down
  // webviews) ⇒ best-effort NO-OP, never reject: callers await this before a page
  // switch / disconnect, and a browser without offline support must not be BLOCKED
  // from those. A genuine write FAILURE (below) still rejects so it can be surfaced.
  if (!available()) return Promise.resolve();
  const copy = update.slice();
  return run(key, () => transact("readwrite", (store) => { store.put(copy, key); }));
}

export function clearOfflineUpdate(key: string): Promise<void> {
  if (!available()) return Promise.resolve();
  return run(key, () => transact("readwrite", (store) => { store.delete(key); }));
}

export async function loadOfflineUpdate(key: string): Promise<Uint8Array | null> {
  if (!available()) return null;
  await (operations.get(key) ?? Promise.resolve()).catch(() => undefined);
  const database = await openDatabase();
  return new Promise<Uint8Array | null>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => {
      const value: unknown = request.result;
      resolve(value instanceof Uint8Array ? value : value instanceof ArrayBuffer ? new Uint8Array(value) : null);
    };
    request.onerror = () => {
      database.close();
      reject(request.error ?? new Error("Offline storage read failed"));
    };
    transaction.oncomplete = () => { database.close(); };
    transaction.onabort = () => { database.close(); };
  });
}

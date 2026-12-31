// What the hosted dashboard remembers in this browser, so that a reload does not
// start over: the folders it may read, and the counts from the last time it did.
// Without storage (a private window, say) it works the same and forgets.

const DB = "agentmon";
const STORE = "handles"; // named when folders were all it held

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = work(t.objectStore(STORE));
      t.oncomplete = () => (db.close(), resolve(req.result));
      t.onerror = t.onabort = () => (db.close(), reject(t.error));
    });
  } catch {
    return undefined;
  }
}

export const keep = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));
export const kept = <T>(key: string) => run<T>("readonly", (s) => s.get(key));
export const forgetAll = () => run("readwrite", (s) => s.clear());

type Permission = { mode: "read" };
interface Asking {
  queryPermission?(o: Permission): Promise<PermissionState>;
  requestPermission?(o: Permission): Promise<PermissionState>;
}
/** Browsers only show the question right after a click. */
export async function mayRead(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const h = handle as unknown as Asking;
  return (await h.queryPermission?.({ mode: "read" })) === "granted" || (await h.requestPermission?.({ mode: "read" })) === "granted";
}

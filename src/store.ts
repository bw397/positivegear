/** Keeps the visitor's inputs in IndexedDB. If storage is unavailable the app still works, unsaved. */
const DB = "positivegear";
const STORE = "inputs";
const KEY = "current";
const OLD_KEY = "positivegear"; // earlier versions used localStorage

let db: IDBDatabase | null = null;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    // Some browsers can leave this hanging; don't hold up the page for it.
    setTimeout(() => reject(new Error("IndexedDB did not open")), 2000);
  });
}

function read<T>(from: IDBDatabase, get: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = get(from.transaction(STORE).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function takeOld(): unknown {
  try {
    return JSON.parse(localStorage.getItem(OLD_KEY) ?? "null");
  } catch {
    return null;
  }
}

/** The saved inputs, or null on a first visit. */
export async function loadInputs(): Promise<object | null> {
  let saved: unknown;
  try {
    db = await open();
    saved = await read<unknown>(db, (s) => s.get(KEY));
    if (!saved && (saved = takeOld())) saveInputs(saved);
  } catch {
    saved ??= takeOld();
  }
  return saved && typeof saved === "object" ? saved : null;
}

export function saveInputs(inputs: unknown) {
  if (!db) return;
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(inputs, KEY);
    tx.oncomplete = () => { try { localStorage.removeItem(OLD_KEY); } catch { /* blocked */ } };
    tx.commit?.(); // write now, so a refresh straight after typing keeps the change
  } catch { /* connection closed by the browser: carry on unsaved */ }
}

export interface SavedProperty { name: string; savedAt: number; inputs: unknown }

// Named entries sit beside the current inputs, one key each, so two open tabs can't overwrite each other's.
const PREFIX = "saved:";
export const savedKey = (name: string) => PREFIX + name.trim().toLowerCase();

/** Saved properties, newest first. */
export async function listSaved(): Promise<SavedProperty[]> {
  if (!db) return [];
  const all = await read<SavedProperty[]>(db, (s) => s.getAll(IDBKeyRange.bound(PREFIX, PREFIX + "\uffff")));
  return all.sort((a, b) => b.savedAt - a.savedAt);
}

function write(change: (store: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error("Storage is not available"));
    const tx = db.transaction(STORE, "readwrite");
    change(tx.objectStore(STORE));
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** Saves under the property's name, replacing any entry with the same name. */
export const putSaved = (property: SavedProperty) => write((s) => s.put(property, savedKey(property.name)));
export const deleteSaved = (name: string) => write((s) => s.delete(savedKey(name)));

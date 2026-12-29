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

function read(from: IDBDatabase): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = from.transaction(STORE).objectStore(STORE).get(KEY);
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
    saved = await read(db);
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

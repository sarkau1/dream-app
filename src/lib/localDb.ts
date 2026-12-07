// Everything the app keeps lives on this device, in one IndexedDB database. IndexedDB (rather
// than localStorage) holds pictures as files and has room for years of dreams.
//
// A tiny promise wrapper is all the app needs, so there's no library: each helper opens one
// transaction and resolves when it has committed, so a resolved write is really saved.

const DB_NAME = 'dusk-and-dawn'
const DB_VERSION = 1

export const STORES = {
  dreams: 'dreams',
  /** The dreamer's private note on a dream, keyed by the dream's id. */
  notes: 'notes',
  thoughts: 'thoughts',
  habits: 'habits',
  /** One row per ticked day: { key: "<habitId>|<day>", habitId, day }. */
  habitChecks: 'habitChecks',
  /** Nights with nothing recalled: { night }. */
  blankNights: 'blankNights',
  /** Dream pictures: { id, blob, thumb }. */
  images: 'images',
} as const

export type StoreName = (typeof STORES)[keyof typeof STORES]

const KEY_PATHS: Record<StoreName, string> = {
  dreams: 'id',
  notes: 'dreamId',
  thoughts: 'id',
  habits: 'id',
  habitChecks: 'key',
  blankNights: 'night',
  images: 'id',
}

export const ALL_STORES = Object.values(STORES) as StoreName[]

let opening: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const store of ALL_STORES) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: KEY_PATHS[store] })
        }
      }
    }
    request.onsuccess = () => {
      const db = request.result
      // Another tab upgrading the database: let it, and reopen on the next call.
      db.onversionchange = () => {
        db.close()
        opening = null
      }
      resolve(db)
    }
    request.onerror = () => {
      opening = null
      reject(request.error ?? new Error('The on-device storage could not be opened.'))
    }
    request.onblocked = () => {
      opening = null
      reject(new Error('Close the app in your other tabs, then try again.'))
    }
  })
  // Ask the browser not to clear the app's data when the device runs low on space.
  void navigator.storage?.persist?.().catch(() => false)
  return opening
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('The change was not saved.'))
  })
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb()
  return done(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>
}

export async function get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb()
  return done(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>
}

export async function put<T>(store: StoreName, value: T): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(store, 'readwrite')
  tx.objectStore(store).put(value)
  return committed(tx)
}

export async function putMany<T>(store: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return
  const db = await openDb()
  const tx = db.transaction(store, 'readwrite')
  const os = tx.objectStore(store)
  for (const value of values) os.put(value)
  return committed(tx)
}

export async function remove(store: StoreName, keys: IDBValidKey | IDBValidKey[]): Promise<void> {
  const list = Array.isArray(keys) ? keys : [keys]
  if (list.length === 0) return
  const db = await openDb()
  const tx = db.transaction(store, 'readwrite')
  const os = tx.objectStore(store)
  for (const key of list) os.delete(key)
  return committed(tx)
}

/**
 * Several writes across stores that must land together or not at all (e.g. a habit and its
 * ticks). `work` queues requests on the given stores; nothing is awaited inside it.
 */
export async function writeTogether(
  stores: StoreName[],
  work: (get: (store: StoreName) => IDBObjectStore) => void,
): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(stores, 'readwrite')
  work((store) => tx.objectStore(store))
  return committed(tx)
}

/** Every record in every store, for the backup. */
export async function dumpAll(): Promise<Record<StoreName, unknown[]>> {
  const db = await openDb()
  const tx = db.transaction(ALL_STORES)
  const entries = await Promise.all(
    ALL_STORES.map(async (store) => [store, await done(tx.objectStore(store).getAll())] as const),
  )
  return Object.fromEntries(entries) as Record<StoreName, unknown[]>
}

/** Replaces everything (or, with `merge`, adds to it) in one transaction. */
export async function loadAll(data: Partial<Record<StoreName, unknown[]>>, { merge = false } = {}) {
  await writeTogether(ALL_STORES, (os) => {
    for (const store of ALL_STORES) {
      if (!merge) os(store).clear()
      for (const value of data[store] ?? []) os(store).put(value)
    }
  })
}

/** Erases every dream, note, habit and picture on this device. */
export async function eraseAll() {
  await loadAll({})
}

/** A readable message for a failed storage call. */
export function storageError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'This device is out of storage space. Free some up, or remove a few dream pictures.'
  }
  const message = error instanceof Error ? error.message : String(error)
  return message || 'Something went wrong saving on this device.'
}

/** Runs a storage call and turns a failure into `{ error }`, the shape the forms expect. */
export async function attempt(action: () => Promise<unknown>): Promise<{ error: string | null }> {
  try {
    await action()
    return { error: null }
  } catch (error) {
    return { error: storageError(error) }
  }
}

/**
 * Tells the app's providers that the stored data was replaced wholesale (restore, import, erase):
 * in this window through a window event, and in the app's other tabs and windows through a
 * BroadcastChannel, so none of them keeps (and later saves back) data that's gone. One channel
 * per window: a BroadcastChannel never hears its own messages, so this window isn't told twice.
 */
const CHANNEL = 'dusk-and-dawn-data'
let channel: BroadcastChannel | null | undefined
function sharedChannel(): BroadcastChannel | null {
  if (channel === undefined) {
    channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null
    if (channel) channel.onmessage = () => window.dispatchEvent(new Event(CHANNEL))
  }
  return channel
}
export function announceDataReplaced() {
  window.dispatchEvent(new Event(CHANNEL))
  try {
    sharedChannel()?.postMessage('replaced')
  } catch {
    // Channel closed or unavailable: only this window is told.
  }
}
export function onDataReplaced(listener: () => void) {
  sharedChannel()
  window.addEventListener(CHANNEL, listener)
  return () => window.removeEventListener(CHANNEL, listener)
}

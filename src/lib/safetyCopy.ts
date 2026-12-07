// Before a restore replaces what's on the device, a backup of it (and of any unsaved drafts) is
// kept here so the restore can be undone. It's in its own small database, apart from the app's
// data (lib/localDb), so backups and restores leave it alone. "Erase everything" (and "Forgot your
// PIN?") removes it too, since it holds the journal. Only the latest copy is kept.

const DB_NAME = 'dusk-and-dawn-safety'
const STORE = 'copies'
const ID = 'before-restore'

export interface SafetyCopy {
  id: typeof ID
  /** A backup file (lib/backup), as made by createBackup. */
  blob: Blob
  takenAt: string
  /** Unsaved drafts at the time (lib/drafts allDrafts); missing in copies kept before this. */
  drafts?: Record<string, string>
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = work(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error ?? new Error('The safety copy could not be saved.'))
    })
  } finally {
    db.close()
  }
}

export async function saveSafetyCopy(blob: Blob, drafts: Record<string, string> = {}): Promise<void> {
  const copy: SafetyCopy = { id: ID, blob, takenAt: new Date().toISOString(), drafts }
  await run('readwrite', (store) => store.put(copy))
}

export async function getSafetyCopy(): Promise<SafetyCopy | undefined> {
  return run('readonly', (store) => store.get(ID) as IDBRequest<SafetyCopy | undefined>)
}

export async function discardSafetyCopy(): Promise<void> {
  await run('readwrite', (store) => store.delete(ID))
}

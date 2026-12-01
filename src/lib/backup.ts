import type { StoredImage } from './dreamImages'
import { forgetImageLinks } from './dreamImages'
import { clearAllDrafts } from './drafts'
import { ALL_STORES, announceDataReplaced, dumpAll, eraseAll, loadAll, type StoreName } from './localDb'

// A backup is one JSON file holding everything on the device, pictures included (as data URLs),
// so it can be kept somewhere safe and restored on this phone or a new one.

const FORMAT = 'dusk-and-dawn-backup'
const VERSION = 1

interface BackupImage {
  id: string
  blob: string
  thumb: string | null
}

interface BackupFile {
  format: typeof FORMAT
  version: number
  exportedAt: string
  data: Partial<Record<StoreName, unknown[]>>
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob()
}

/** Everything on the device as the text of a backup file. */
export async function createBackup(): Promise<string> {
  const data = await dumpAll()
  const images = await Promise.all(
    (data.images as StoredImage[]).map(
      async (image): Promise<BackupImage> => ({
        id: image.id,
        blob: await blobToDataUrl(image.blob),
        thumb: image.thumb ? await blobToDataUrl(image.thumb) : null,
      }),
    ),
  )
  const file: BackupFile = {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    data: { ...data, images },
  }
  return JSON.stringify(file)
}

export interface BackupSummary {
  dreams: number
  thoughts: number
  habits: number
  exportedAt: string
}

/** Reads a backup file; throws a readable error if it isn't one. */
export function readBackup(text: string): { file: BackupFile; summary: BackupSummary } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('That file isn’t a Dusk & Dawn backup.')
  }
  const file = parsed as Partial<BackupFile>
  if (!file || file.format !== FORMAT || typeof file.data !== 'object' || file.data === null) {
    throw new Error('That file isn’t a Dusk & Dawn backup.')
  }
  if ((file.version ?? 0) > VERSION) {
    throw new Error('That backup was made by a newer version of the app. Update the app first.')
  }
  const count = (store: StoreName) => (Array.isArray(file.data![store]) ? file.data![store]!.length : 0)
  return {
    file: file as BackupFile,
    summary: {
      dreams: count('dreams'),
      thoughts: count('thoughts'),
      habits: count('habits'),
      exportedAt: file.exportedAt ?? '',
    },
  }
}

/** Replaces everything on the device with the backup's contents. */
export async function restoreBackup(file: BackupFile) {
  const data: Partial<Record<StoreName, unknown[]>> = {}
  for (const store of ALL_STORES) {
    const rows = file.data[store]
    if (Array.isArray(rows)) data[store] = rows
  }
  data.images = await Promise.all(
    ((data.images ?? []) as BackupImage[]).map(
      async (image): Promise<StoredImage> => ({
        id: image.id,
        blob: await dataUrlToBlob(image.blob),
        thumb: image.thumb ? await dataUrlToBlob(image.thumb) : null,
      }),
    ),
  )
  await loadAll(data)
  forgetImageLinks()
  clearAllDrafts()
  announceDataReplaced()
}

/** Erases every dream, note, habit, diary entry, picture and draft on this device. */
export async function eraseEverything() {
  await eraseAll()
  forgetImageLinks()
  clearAllDrafts()
  announceDataReplaced()
}

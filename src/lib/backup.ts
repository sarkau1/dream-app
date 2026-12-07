import { blobToDataUrl, checkRecord } from './backupRecords'
import type { StoredImage } from './dreamImages'
import { forgetImageLinks } from './dreamImages'
import { allDrafts, clearAllDrafts, restoreDrafts } from './drafts'
import { markBackedUp } from './backupReminder'
import { ALL_STORES, announceDataReplaced, dumpAll, eraseAll, loadAll, type StoreName } from './localDb'
import { discardSafetyCopy, getSafetyCopy, saveSafetyCopy } from './safetyCopy'

// A backup is one file holding everything on the device, pictures included (as data URLs), so it
// can be kept somewhere safe and restored on this phone or a new one.
//
// Version 2 is still one valid JSON document, but laid out one record per line:
//
//   {"format":"dusk-and-dawn-backup","version":2,"exportedAt":"…","records":[
//   {"store":"dreams","row":{…}},
//   {"store":"images","row":{"id":"…","blob":"data:image/webp;base64,…","thumb":…}}
//   ]}
//
// so it can be written and read a line at a time. Version 1 (everything in one JSON string,
// which needed the whole journal and every picture in memory at once) can still be restored.

const FORMAT = 'dusk-and-dawn-backup'
const VERSION = 2
const RECORDS_OPEN = '"records":['
const RECORDS_CLOSE = ']}'

export type BackupData = Partial<Record<StoreName, unknown[]>>

export interface BackupSummary {
  dreams: number
  thoughts: number
  habits: number
  exportedAt: string
}

export interface Backup {
  /** Checked records, ready to write; pictures as Blobs. */
  data: BackupData
  summary: BackupSummary
  /** Records left out because they were damaged or incomplete. */
  skipped: number
}

function summarize(data: BackupData, exportedAt: string): BackupSummary {
  return {
    dreams: data.dreams?.length ?? 0,
    thoughts: data.thoughts?.length ?? 0,
    habits: data.habits?.length ?? 0,
    exportedAt,
  }
}

/** Joins text into a Blob in pieces, so a backup with many pictures is never one huge string. */
class BlobWriter {
  private parts: BlobPart[] = []
  private pending: string[] = []
  private size = 0

  write(text: string) {
    this.pending.push(text)
    this.size += text.length
    if (this.size > 4_000_000) this.flush()
  }

  private flush() {
    this.parts.push(new Blob(this.pending))
    this.pending = []
    this.size = 0
  }

  blob(type: string) {
    this.flush()
    return new Blob(this.parts, { type })
  }
}

/** Everything on the device as a backup file, what's in it, and how many records in all. */
export async function createBackup(): Promise<{ blob: Blob; summary: BackupSummary; records: number }> {
  const data = await dumpAll()
  const records = ALL_STORES.reduce((sum, store) => sum + data[store].length, 0)
  const exportedAt = new Date().toISOString()
  const out = new BlobWriter()
  out.write(`{"format":"${FORMAT}","version":${VERSION},"exportedAt":"${exportedAt}",${RECORDS_OPEN}`)
  let first = true
  for (const store of ALL_STORES) {
    for (const value of data[store]) {
      let row = value
      if (store === 'images') {
        // One picture at a time, written out before the next is read.
        const image = value as StoredImage
        row = {
          id: image.id,
          blob: await blobToDataUrl(image.blob),
          thumb: image.thumb ? await blobToDataUrl(image.thumb) : null,
        }
      }
      out.write(`${first ? '' : ','}\n${JSON.stringify({ store, row })}`)
      first = false
    }
  }
  out.write(`\n${RECORDS_CLOSE}\n`)
  return { blob: out.blob('application/json'), summary: summarize(data, exportedAt), records }
}

/**
 * The file's lines, read a piece at a time. A long line (a picture) arrives over many pieces; they
 * are collected in a list and only each new piece is searched for the line break, so reading it
 * takes time in proportion to its length.
 */
export async function* lines(file: Blob): AsyncGenerator<string> {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader()
  let pieces: string[] = []
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    let start = 0
    let end: number
    while ((end = value.indexOf('\n', start)) >= 0) {
      pieces.push(value.slice(start, end))
      yield pieces.join('').replace(/\r$/, '')
      pieces = []
      start = end + 1
    }
    if (start < value.length) pieces.push(value.slice(start))
  }
  if (pieces.length > 0) yield pieces.join('')
}

const NOT_A_BACKUP = 'That file isn’t a Dusk & Dawn backup.'

function checkHeader(header: unknown): string {
  const file = header as { format?: unknown; version?: unknown; exportedAt?: unknown } | null
  if (!file || typeof file !== 'object' || file.format !== FORMAT) throw new Error(NOT_A_BACKUP)
  if (typeof file.version === 'number' && file.version > VERSION) {
    throw new Error('That backup was made by a newer version of the app. Update the app first.')
  }
  return typeof file.exportedAt === 'string' ? file.exportedAt : ''
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Reads and checks a backup file; throws a readable error if it isn't one. */
export async function readBackup(file: Blob): Promise<Backup> {
  const data: BackupData = {}
  let skipped = 0
  const add = (store: unknown, row: unknown) => {
    const checked = typeof store === 'string' ? checkRecord(store, row) : null
    if (checked) (data[store as StoreName] ??= []).push(checked)
    else skipped++
  }

  const it = lines(file)
  let first = await it.next()
  while (!first.done && first.value.trim() === '') first = await it.next()
  if (first.done) throw new Error(NOT_A_BACKUP)
  const head = first.value.trim()
  let exportedAt: string

  if (head.endsWith(RECORDS_OPEN)) {
    // Version 2: a header line, then one record per line.
    exportedAt = checkHeader(parseJson(head + RECORDS_CLOSE))
    let closed = false
    for await (const raw of it) {
      const line = raw.trim().replace(/,$/, '')
      if (line === '') continue
      if (line === RECORDS_CLOSE) {
        closed = true
        break
      }
      const record = parseJson(line) as { store?: unknown; row?: unknown } | undefined
      add(record?.store, record?.row)
    }
    if (!closed) {
      throw new Error('That backup file is incomplete: it may not have finished saving. Try another copy.')
    }
  } else {
    // Version 1 (the whole file is one JSON document), or a version 2 file a tool has
    // reformatted, so its records are no longer one per line: read it whole.
    const text = [head]
    for await (const line of it) text.push(line)
    const parsed = parseJson(text.join('\n')) as { data?: unknown; records?: unknown } | undefined
    exportedAt = checkHeader(parsed)
    if (Array.isArray(parsed?.records)) {
      for (const record of parsed.records as ({ store?: unknown; row?: unknown } | null)[]) {
        add(record?.store, record?.row)
      }
    } else {
      const stores = parsed?.data
      if (typeof stores !== 'object' || stores === null) throw new Error(NOT_A_BACKUP)
      for (const [store, rows] of Object.entries(stores)) {
        if (Array.isArray(rows)) for (const row of rows) add(store, row)
      }
    }
  }

  return { data, summary: summarize(data, exportedAt), skipped }
}

interface RestoreOptions {
  /** Keep what's on the device (records and drafts) as a safety copy first. Default true. */
  safetyCopy?: boolean
  /**
   * The backup came from a file the user has, so the device now matches a backup and the
   * reminder can rest. False for an undo, whose data exists nowhere else. Default true.
   */
  fromFile?: boolean
  /** Drafts to put back after the restore (an undo brings back the drafts it took). */
  drafts?: Record<string, string>
}

/**
 * Replaces everything on the device with the backup's contents. Unless `safetyCopy` is false,
 * what was on the device, unsaved drafts included, is first kept as a safety copy
 * (lib/safetyCopy), so this can be undone.
 */
export async function restoreBackup(backup: Backup, { safetyCopy = true, fromFile = true, drafts }: RestoreOptions = {}) {
  if (safetyCopy) {
    const current = await createBackup()
    const currentDrafts = allDrafts()
    if (current.records > 0 || Object.keys(currentDrafts).length > 0) {
      try {
        await saveSafetyCopy(current.blob, currentDrafts)
      } catch {
        throw new Error(
          'There isn’t room to keep a copy of what’s on this device first. Download a backup of it, ' +
            'free some space or erase it, then restore again.',
        )
      }
    } else {
      // Nothing here to keep: an older copy must not linger, or Undo would bring back stale data.
      await discardSafetyCopy()
    }
  }
  await loadAll(backup.data)
  forgetImageLinks()
  clearAllDrafts()
  if (drafts) restoreDrafts(drafts)
  // What's on the device now is exactly what's in a backup file.
  if (fromFile) markBackedUp()
  announceDataReplaced()
}

/**
 * Puts back what was on the device before the last restore, drafts included, then removes the
 * safety copy. Not counted as a backup: that data now exists only on this device.
 */
export async function undoRestore() {
  const copy = await getSafetyCopy()
  if (!copy) throw new Error('There’s no earlier restore to undo.')
  await restoreBackup(await readBackup(copy.blob), { safetyCopy: false, fromFile: false, drafts: copy.drafts ?? {} })
  await discardSafetyCopy()
}

/**
 * Erases every dream, note, habit, diary entry, picture and draft on this device, and the safety
 * copy from the last restore, which holds the journal too.
 */
export async function eraseEverything() {
  await eraseAll()
  forgetImageLinks()
  clearAllDrafts()
  try {
    await discardSafetyCopy()
  } finally {
    announceDataReplaced()
  }
}

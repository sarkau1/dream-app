import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackup, eraseEverything, lines, readBackup, restoreBackup, undoRestore } from './backup'
import { lastBackupAt } from './backupReminder'
import { draftKey, loadDraft, saveDraft } from './drafts'
import { blobToDataUrl, checkRecord, dataUrlToBlob } from './backupRecords'
import type { StoredImage } from './dreamImages'
import { announceDataReplaced, dumpAll, eraseAll, getAll, loadAll, onDataReplaced, STORES } from './localDb'
import { discardSafetyCopy, getSafetyCopy, saveSafetyCopy } from './safetyCopy'

// Restores tell the app's providers through a window event; Vitest runs in Node, without one.
vi.stubGlobal('window', new EventTarget())
// Drafts and the backup reminder use localStorage, which Node lacks: a small in-memory one. As in
// a browser, saved items are its own properties, so Object.keys(localStorage) lists them.
const storage: Record<string, string> = {}
for (const [name, value] of Object.entries({
  getItem: (key: string) => (Object.hasOwn(storage, key) ? storage[key] : null),
  setItem: (key: string, value: string) => void (storage[key] = String(value)),
  removeItem: (key: string) => void delete storage[key],
  clear: () => Object.keys(storage).forEach((key) => delete storage[key]),
})) {
  Object.defineProperty(storage, name, { value, enumerable: false })
}
vi.stubGlobal('localStorage', storage)

const text = (value: unknown) => new Blob([typeof value === 'string' ? value : JSON.stringify(value)])

const dream = {
  id: 'd1',
  title: 'Flying',
  body: 'Over the sea',
  mood: 'Lucid',
  symbols: ['sea'],
  dreamtOn: '2026-11-30',
  createdAt: '2026-11-30T07:00:00.000Z',
  imagePath: 'img1',
}
const habit = { id: 'h1', name: 'Read', emoji: '📖', days: [0, 1, 2], sortOrder: 1, createdOn: '2026-11-01', archivedOn: null }
const picture = new Uint8Array([137, 80, 78, 71, 0, 255, 10, 13])

beforeEach(async () => {
  await eraseAll()
  await discardSafetyCopy()
  localStorage.clear()
})

describe('backup files', () => {
  it('round-trips everything, pictures included', async () => {
    await loadAll({
      dreams: [dream],
      notes: [{ dreamId: 'd1', body: 'Freedom', updatedAt: '2026-11-30T08:00:00.000Z' }],
      habits: [habit],
      habitChecks: [{ key: 'h1|2026-11-30', habitId: 'h1', day: '2026-11-30' }],
      blankNights: [{ night: '2026-11-29' }],
      images: [{ id: 'img1', blob: new Blob([picture], { type: 'image/png' }), thumb: null }],
    })
    const { blob, summary } = await createBackup()
    expect(summary).toMatchObject({ dreams: 1, habits: 1, thoughts: 0 })

    await eraseAll()
    const backup = await readBackup(blob)
    expect(backup.skipped).toBe(0)
    await restoreBackup(backup)

    const data = await dumpAll()
    expect(data.dreams).toEqual([dream])
    expect(data.habits).toEqual([habit])
    expect(data.notes).toHaveLength(1)
    expect(data.habitChecks).toHaveLength(1)
    expect(data.blankNights).toEqual([{ night: '2026-11-29' }])
    const [image] = data.images as StoredImage[]
    expect(image.blob.type).toBe('image/png')
    expect(new Uint8Array(await image.blob.arrayBuffer())).toEqual(picture)
  })

  it('writes one record per line inside a valid JSON document', async () => {
    await loadAll({ dreams: [dream], habits: [habit] })
    const raw = await (await createBackup()).blob.text()
    const parsed = JSON.parse(raw)
    expect(parsed).toMatchObject({ format: 'dusk-and-dawn-backup', version: 2 })
    expect(parsed.records).toHaveLength(2)
    expect(raw.trim().split('\n')).toHaveLength(4)
  })

  it('reads a version 2 file that a tool has reformatted', async () => {
    await loadAll({ dreams: [dream], habits: [habit] })
    const raw = await (await createBackup()).blob.text()
    const backup = await readBackup(text(JSON.stringify(JSON.parse(raw), null, 2)))
    expect(backup.summary).toMatchObject({ dreams: 1, habits: 1 })
    expect(backup.skipped).toBe(0)
  })

  it('reads lines split across pieces, long ones included', async () => {
    const long = 'x'.repeat(200_000)
    const file = new Blob(['a\r\nb', 'c\n', long.slice(0, 50_000), long.slice(50_000), '\nlast'])
    const read: string[] = []
    for await (const line of lines(file)) read.push(line)
    expect(read).toEqual(['a', 'bc', long, 'last'])
  })

  it('still reads version 1 backups', async () => {
    const backup = await readBackup(
      text({
        format: 'dusk-and-dawn-backup',
        version: 1,
        exportedAt: '2026-12-01T10:00:00Z',
        data: { dreams: [dream], habits: [habit], thoughts: [], images: [] },
      }),
    )
    expect(backup.summary).toEqual({ dreams: 1, habits: 1, thoughts: 0, exportedAt: '2026-12-01T10:00:00Z' })
    expect(backup.skipped).toBe(0)
  })

  it('leaves out damaged records and counts them', async () => {
    const lines = [
      '{"format":"dusk-and-dawn-backup","version":2,"exportedAt":"2026-12-01T10:00:00Z","records":[',
      `${JSON.stringify({ store: 'dreams', row: dream })},`,
      `${JSON.stringify({ store: 'dreams', row: { id: 'd2', title: 'No date', body: '' } })},`,
      '{"store":"dreams","row":{"id":"d3", broken json',
      `${JSON.stringify({ store: 'mystery', row: { id: 'x' } })},`,
      `${JSON.stringify({ store: 'images', row: { id: 'i', blob: 'not a picture' } })}`,
      ']}',
    ]
    const backup = await readBackup(text(lines.join('\n')))
    expect(backup.data.dreams).toHaveLength(1)
    expect(backup.skipped).toBe(4)
  })

  it('rejects files that aren’t backups, cut-off files and newer versions', async () => {
    await expect(readBackup(text('not json'))).rejects.toThrow('isn’t a Dusk & Dawn backup')
    await expect(readBackup(text({ dreams: [] }))).rejects.toThrow('isn’t a Dusk & Dawn backup')
    await expect(readBackup(text(''))).rejects.toThrow('isn’t a Dusk & Dawn backup')
    await expect(
      readBackup(text('{"format":"dusk-and-dawn-backup","version":2,"records":[\n{"store":"dreams","row":{}},')),
    ).rejects.toThrow('incomplete')
    await expect(readBackup(text({ format: 'dusk-and-dawn-backup', version: 99, data: {} }))).rejects.toThrow(
      'newer version',
    )
  })
})

describe('restoring', () => {
  it('keeps a safety copy of what was there, which puts it back', async () => {
    await loadAll({ dreams: [dream] })
    const other = { ...dream, id: 'd9', title: 'Falling' }
    await restoreBackup(await readBackup(text({ format: 'dusk-and-dawn-backup', version: 1, data: { dreams: [other] } })))
    expect((await getAll(STORES.dreams)).map((d) => (d as { id: string }).id)).toEqual(['d9'])

    const copy = await getSafetyCopy()
    expect(copy).toBeDefined()
    await restoreBackup(await readBackup(copy!.blob), { safetyCopy: false })
    expect((await getAll(STORES.dreams)).map((d) => (d as { id: string }).id)).toEqual(['d1'])
  })

  it('keeps no safety copy when the device was empty', async () => {
    await restoreBackup(await readBackup(text({ format: 'dusk-and-dawn-backup', version: 1, data: { dreams: [dream] } })))
    expect(await getSafetyCopy()).toBeUndefined()
  })

  it('removes an older safety copy when restoring onto an empty device', async () => {
    await saveSafetyCopy(text('stale'))
    await restoreBackup(await readBackup(text({ format: 'dusk-and-dawn-backup', version: 1, data: { dreams: [dream] } })))
    expect(await getSafetyCopy()).toBeUndefined()
  })

  it('keeps a safety copy when the device only had blank nights or ticks', async () => {
    await loadAll({ blankNights: [{ night: '2026-11-29' }] })
    await restoreBackup(await readBackup(text({ format: 'dusk-and-dawn-backup', version: 1, data: { dreams: [dream] } })))
    expect(await getSafetyCopy()).toBeDefined()
    await undoRestore()
    expect(await getAll(STORES.blankNights)).toEqual([{ night: '2026-11-29' }])
  })

  it('brings unsaved drafts back on undo, and an undo isn’t counted as a backup', async () => {
    await loadAll({ dreams: [dream] })
    const draft = { values: { title: 'Half', body: 'typed', mood: null, symbols: [], dreamtOn: '2026-12-01' }, base: null }
    saveDraft(draftKey(null), draft)

    await restoreBackup(await readBackup(text({ format: 'dusk-and-dawn-backup', version: 1, data: { habits: [habit] } })))
    expect(loadDraft(draftKey(null))).toBeNull()
    expect(lastBackupAt()).not.toBeNull()

    localStorage.clear()
    await undoRestore()
    expect(loadDraft(draftKey(null))).toEqual(draft)
    expect(lastBackupAt()).toBeNull()
    expect((await getAll(STORES.dreams)).map((d) => (d as { id: string }).id)).toEqual(['d1'])
    expect(await getSafetyCopy()).toBeUndefined()
  })
})

describe('erasing', () => {
  it('removes the safety copy too, so the old journal can’t be put back', async () => {
    await loadAll({ dreams: [dream] })
    await restoreBackup(await readBackup(text({ format: 'dusk-and-dawn-backup', version: 1, data: { habits: [habit] } })))
    expect(await getSafetyCopy()).toBeDefined()
    await eraseEverything()
    expect(await getSafetyCopy()).toBeUndefined()
    expect(await getAll(STORES.habits)).toEqual([])
  })
})

describe('telling the app the data was replaced', () => {
  it('tells this window once, and hears other tabs', async () => {
    const heard = vi.fn()
    const stop = onDataReplaced(heard)
    try {
      announceDataReplaced()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(heard).toHaveBeenCalledTimes(1)

      const otherTab = new BroadcastChannel('dusk-and-dawn-data')
      otherTab.postMessage('replaced')
      otherTab.close()
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(heard).toHaveBeenCalledTimes(2)
    } finally {
      stop()
    }
  })
})

describe('checkRecord', () => {
  it('fills in what can be filled in and keeps unknown fields', () => {
    expect(
      checkRecord('dreams', { id: 'd', title: 't', body: 'b', dreamtOn: '2026-01-02', mood: 'Weird', extra: 1 }),
    ).toEqual({
      id: 'd',
      title: 't',
      body: 'b',
      dreamtOn: '2026-01-02',
      mood: null,
      symbols: [],
      imagePath: null,
      createdAt: '2026-01-02T00:00:00.000Z',
      extra: 1,
    })
    expect(checkRecord('habits', { id: 'h', name: 'Run', createdOn: '2026-01-01', days: [1, 9, 'x'] })).toMatchObject({
      days: [1],
      sortOrder: 0,
      emoji: null,
      archivedOn: null,
    })
  })

  it('rebuilds habit tick keys', () => {
    expect(checkRecord('habitChecks', { key: 'wrong', habitId: 'h', day: '2026-01-01' })).toMatchObject({
      key: 'h|2026-01-01',
    })
  })

  it('rejects records it can’t use', () => {
    expect(checkRecord('dreams', null)).toBeNull()
    expect(checkRecord('dreams', [dream])).toBeNull()
    expect(checkRecord('thoughts', { id: 't', title: 'x', body: 'y' })).toBeNull()
    expect(checkRecord('blankNights', { night: 'yesterday' })).toBeNull()
    expect(checkRecord('unknown', { id: 'x' })).toBeNull()
  })
})

describe('picture encoding', () => {
  it('turns a picture into a data URL and back', async () => {
    const url = await blobToDataUrl(new Blob([picture], { type: 'image/webp' }))
    expect(url.startsWith('data:image/webp;base64,')).toBe(true)
    const back = dataUrlToBlob(url)
    expect(back.type).toBe('image/webp')
    expect(new Uint8Array(await back.arrayBuffer())).toEqual(picture)
  })
})

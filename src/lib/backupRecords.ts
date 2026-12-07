import { DREAM_MOODS } from '../types/dream'
import { THOUGHT_KINDS } from '../types/thought'
import type { StoredImage } from './dreamImages'
import { EVERY_DAY } from './habits'
import type { StoreName } from './localDb'

// Checks each record read from a backup before it's written to the device, so a damaged or
// hand-edited file can't leave the app with entries it would crash on. A record missing what the
// app can't do without (an id, a title, a date) is skipped; anything it can sensibly fill in
// (no mood, no tags) is filled in. Fields the app doesn't know are kept as they are.

type Row = Record<string, unknown>

const isString = (value: unknown): value is string => typeof value === 'string'
const isDay = (value: unknown): value is string => isString(value) && /^\d{4}-\d{2}-\d{2}$/.test(value)
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter(isString) : [])
const oneOf = <T extends string>(options: readonly T[], value: unknown): T | null =>
  options.includes(value as T) ? (value as T) : null

const weekdays = (value: unknown): number[] | null =>
  Array.isArray(value) ? value.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6) : null

/** A habit's earlier schedules, keeping only well-formed entries, oldest first. */
const scheduleHistory = (value: unknown): { until: string; days: number[] }[] =>
  (Array.isArray(value) ? value : [])
    .filter((entry): entry is Row => typeof entry === 'object' && entry !== null && isDay((entry as Row).until))
    .map((entry) => ({ until: entry.until as string, days: weekdays(entry.days) ?? EVERY_DAY }))
    .sort((a, b) => a.until.localeCompare(b.until))

const CHECKS: Record<Exclude<StoreName, 'images'>, (row: Row) => Row | null> = {
  dreams: (row) =>
    isString(row.id) && isString(row.title) && isString(row.body) && isDay(row.dreamtOn)
      ? {
          ...row,
          mood: oneOf(DREAM_MOODS, row.mood),
          symbols: strings(row.symbols),
          imagePath: isString(row.imagePath) ? row.imagePath : null,
          createdAt: isString(row.createdAt) ? row.createdAt : `${row.dreamtOn}T00:00:00.000Z`,
        }
      : null,

  notes: (row) =>
    isString(row.dreamId) && isString(row.body)
      ? { ...row, updatedAt: isString(row.updatedAt) ? row.updatedAt : new Date().toISOString() }
      : null,

  thoughts: (row) =>
    isString(row.id) && isString(row.title) && isString(row.body) && isDay(row.writtenOn)
      ? {
          ...row,
          kind: oneOf(THOUGHT_KINDS, row.kind),
          tags: strings(row.tags),
          createdAt: isString(row.createdAt) ? row.createdAt : `${row.writtenOn}T00:00:00.000Z`,
        }
      : null,

  habits: (row) =>
    isString(row.id) && isString(row.name) && isDay(row.createdOn)
      ? {
          ...row,
          emoji: isString(row.emoji) ? row.emoji : null,
          days: weekdays(row.days) ?? EVERY_DAY,
          sortOrder: typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder) ? row.sortOrder : 0,
          archivedOn: isDay(row.archivedOn) ? row.archivedOn : null,
          // Earlier schedules (see Habit.daysHistory): broken entries are dropped, and a habit
          // without any keeps none.
          ...(row.daysHistory !== undefined && { daysHistory: scheduleHistory(row.daysHistory) }),
          ...(row.replaced !== undefined && { replaced: row.replaced === true }),
        }
      : null,

  // The key is rebuilt from its parts, so it always matches what the habit tracker looks up.
  habitChecks: (row) =>
    isString(row.habitId) && isDay(row.day) ? { ...row, key: `${row.habitId}|${row.day}` } : null,

  blankNights: (row) => (isDay(row.night) ? row : null),
}

/** A checked copy of a record for `store`, or null if it can't be used. Pictures are decoded. */
export function checkRecord(store: string, value: unknown): Row | StoredImage | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const row = value as Row
  if (store === 'images') {
    if (!isString(row.id) || !isString(row.blob)) return null
    try {
      return {
        id: row.id,
        blob: dataUrlToBlob(row.blob),
        thumb: isString(row.thumb) ? dataUrlToBlob(row.thumb) : null,
      }
    } catch {
      return null
    }
  }
  const check = CHECKS[store as keyof typeof CHECKS]
  return check ? check(row) : null
}

/** A picture as text for the backup file. */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  // In slices: spreading a whole picture into one call overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`
}

/** The picture back from its text; throws if it isn't a base64 data URL. */
export function dataUrlToBlob(url: string): Blob {
  const match = /^data:([^;,]*)(?:;[^;,]*)*;base64,(.*)$/s.exec(url)
  if (!match) throw new Error('Not a picture.')
  const binary = atob(match[2])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: match[1] })
}

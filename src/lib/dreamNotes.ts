import { attempt, get, remove, put, storageError, STORES } from './localDb'

// The dreamer's private note on a dream: what they think it means.

export const MAX_NOTE_LENGTH = 20000

export interface DreamNoteRecord {
  dreamId: string
  body: string
  updatedAt: string
}

export async function fetchNote(dreamId: string) {
  try {
    const note = await get<DreamNoteRecord>(STORES.notes, dreamId)
    return { note: note?.body ?? '', error: null }
  } catch (error) {
    return { note: '', error: storageError(error) }
  }
}

/** Saves the note, or removes it when `body` is blank. */
export function saveNote(dreamId: string, body: string) {
  const text = body.trim()
  return attempt(() =>
    text
      ? put<DreamNoteRecord>(STORES.notes, { dreamId, body: text, updatedAt: new Date().toISOString() })
      : remove(STORES.notes, dreamId),
  )
}

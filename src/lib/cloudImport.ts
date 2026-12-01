import type { StoredImage } from './dreamImages'
import { forgetImageLinks } from './dreamImages'
import type { DreamNoteRecord } from './dreamNotes'
import type { Habit } from './habits'
import { checkKey, type HabitCheckRecord } from './habitsApi'
import { announceDataReplaced, loadAll } from './localDb'
import { isSupabaseConfigured, supabase } from './supabaseClient'
import type { DreamMood, DreamPost } from '../types/dream'
import type { Thought, ThoughtKind } from '../types/thought'

// One-time copy from the old online version of the app (a Supabase account) onto this device.
// Signs in, reads everything the account owns, adds it to what's already here and signs out.
// Ids are kept, so running it twice doesn't make duplicates.

export const canImportFromCloud = isSupabaseConfigured

const BUCKET = 'dream-images'
// Supabase returns at most 1000 rows a request.
const PAGE = 1000

type Row = Record<string, unknown>

async function fetchAll(table: string, columns: string, userId: string): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq('user_id', userId)
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`Couldn’t read your ${table.replace('_', ' ')}: ${error.message}`)
    rows.push(...((data ?? []) as unknown as Row[]))
    if (!data || data.length < PAGE) return rows
  }
}

const thumbPath = (path: string) => path.replace(/(\.[a-z]+)$/, '.thumb$1')

async function download(path: string): Promise<Blob | null> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  return error ? null : data
}

export interface ImportResult {
  dreams: number
  thoughts: number
  habits: number
  pictures: number
  missingPictures: number
}

export async function importFromCloud(
  email: string,
  password: string,
  onProgress: (message: string) => void,
): Promise<ImportResult> {
  onProgress('Signing in…')
  const { data: signIn, error: signInError } = await supabase.auth.signInWithPassword({ email, password })
  if (signInError || !signIn.user) {
    throw new Error(
      /invalid login credentials/i.test(signInError?.message ?? '')
        ? 'That email and password don’t match an account.'
        : (signInError?.message ?? 'Couldn’t sign in.'),
    )
  }
  const userId = signIn.user.id

  try {
    onProgress('Reading your dreams, notes, habits and diary…')
    const [dreamRows, noteRows, thoughtRows, habitRows, checkRows, blankRows] = await Promise.all([
      fetchAll('dreams', 'id, title, body, mood, symbols, dreamt_on, image_path, created_at', userId),
      fetchAll('dream_notes', 'dream_id, body, updated_at', userId),
      fetchAll('thoughts', 'id, title, body, kind, tags, written_on, created_at', userId),
      fetchAll('habits', 'id, name, emoji, days, sort_order, created_on, archived_on, created_at', userId),
      fetchAll('habit_checks', 'habit_id, day', userId),
      // Older databases may not have this table; blank nights are a nicety.
      fetchAll('blank_nights', 'night', userId).catch(() => [] as Row[]),
    ])

    // Pictures: each dream's file and its small copy. The on-device id comes from the online path,
    // so importing again replaces a picture instead of storing a second copy.
    const images: StoredImage[] = []
    const imageIds = new Map<string, string>()
    let missingPictures = 0
    const withPictures = dreamRows.filter((row) => row.image_path)
    for (const [index, row] of withPictures.entries()) {
      onProgress(`Copying pictures (${index + 1} of ${withPictures.length})…`)
      const path = row.image_path as string
      const blob = await download(path)
      if (!blob) {
        missingPictures++
        continue
      }
      const id = `cloud:${path}`
      images.push({ id, blob, thumb: await download(thumbPath(path)) })
      imageIds.set(path, id)
    }

    const dreams: DreamPost[] = dreamRows.map((row) => ({
      id: row.id as string,
      createdAt: row.created_at as string,
      title: row.title as string,
      body: row.body as string,
      mood: (row.mood as DreamMood | null) ?? null,
      symbols: (row.symbols as string[] | null) ?? [],
      dreamtOn: row.dreamt_on as string,
      imagePath: imageIds.get(row.image_path as string) ?? null,
    }))
    const notes: DreamNoteRecord[] = noteRows.map((row) => ({
      dreamId: row.dream_id as string,
      body: row.body as string,
      updatedAt: (row.updated_at as string) ?? new Date().toISOString(),
    }))
    const thoughts: Thought[] = thoughtRows.map((row) => ({
      id: row.id as string,
      createdAt: row.created_at as string,
      title: row.title as string,
      body: row.body as string,
      kind: (row.kind as ThoughtKind | null) ?? null,
      tags: (row.tags as string[] | null) ?? [],
      writtenOn: row.written_on as string,
    }))
    const habits: (Habit & { createdAt: string })[] = habitRows.map((row) => ({
      id: row.id as string,
      name: row.name as string,
      emoji: (row.emoji as string | null) ?? null,
      days: row.days as number[],
      sortOrder: row.sort_order as number,
      createdOn: row.created_on as string,
      archivedOn: (row.archived_on as string | null) ?? null,
      createdAt: row.created_at as string,
    }))
    const habitChecks: HabitCheckRecord[] = checkRows.map((row) => ({
      key: checkKey(row.habit_id as string, row.day as string),
      habitId: row.habit_id as string,
      day: row.day as string,
    }))
    const blankNights = blankRows.map((row) => ({ night: row.night as string }))

    onProgress('Saving on this device…')
    await loadAll({ dreams, notes, thoughts, habits, habitChecks, blankNights, images }, { merge: true })
    forgetImageLinks()
    announceDataReplaced()

    return {
      dreams: dreams.length,
      thoughts: thoughts.length,
      habits: habits.length,
      pictures: images.length,
      missingPictures,
    }
  } finally {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  }
}

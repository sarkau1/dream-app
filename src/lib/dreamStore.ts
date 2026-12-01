import { PREVIEW_LENGTH, type DreamInput, type DreamPost, type DreamSummary } from '../types/dream'

// Pure helpers for dreams kept on the device (see context/DreamPostContext).

/** A dream ready to store: the form's values, trimmed, with its id and creation time. */
export function toStored(input: DreamInput, id: string, createdAt: string, imagePath: string | null): DreamPost {
  return {
    id,
    createdAt,
    title: input.title.trim(),
    body: input.body.trim(),
    mood: input.mood,
    symbols: input.symbols,
    dreamtOn: input.dreamtOn,
    imagePath,
  }
}

export function summarize({ body, ...rest }: DreamPost): DreamSummary {
  return { ...rest, preview: body.slice(0, PREVIEW_LENGTH) }
}

// Journal order: by the night dreamt, newest first, then by when it was written down.
export function byDreamtOnDesc(a: Pick<DreamPost, 'dreamtOn' | 'createdAt'>, b: Pick<DreamPost, 'dreamtOn' | 'createdAt'>) {
  if (a.dreamtOn !== b.dreamtOn) return a.dreamtOn < b.dreamtOn ? 1 : -1
  return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
}

/** Ids of the dreams whose text contains `query`, ignoring case. */
export function searchBodies(dreams: Pick<DreamPost, 'id' | 'body'>[], query: string): string[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return dreams.filter((dream) => dream.body.toLowerCase().includes(needle)).map((dream) => dream.id)
}

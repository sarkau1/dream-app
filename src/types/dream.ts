export const DREAM_MOODS = ['Lucid', 'Nightmare', 'Recurring', 'Peaceful', 'Confusing'] as const
export type DreamMood = (typeof DREAM_MOODS)[number]

export const MAX_TITLE_LENGTH = 200
export const MAX_BODY_LENGTH = 20000
export const MAX_SYMBOLS = 30

/** The user-editable fields of a dream, as written by DreamForm. */
export interface DreamInput {
  title: string
  body: string
  mood: DreamMood | null
  symbols: string[]
  /** The night the dream happened, "YYYY-MM-DD" (see lib/dates). */
  dreamtOn: string
  /**
   * The id of the dream's picture in the on-device image store (lib/dreamImages), or null.
   * Left out (undefined) by writes that don't touch the picture.
   */
  imagePath?: string | null
}

/** A saved dream, as kept on the device. */
export interface DreamPost extends DreamInput {
  id: string
  createdAt: string
}

/** A dream in an export, with the dreamer's private note on it if they wrote one. */
export interface ExportedDream extends DreamPost {
  note?: string
}

/** Characters of the body kept as a DreamSummary's preview. */
export const PREVIEW_LENGTH = 400

/** A dream as listed in the journal, with a short preview of its text. */
export interface DreamSummary extends Omit<DreamPost, 'body'> {
  preview: string
}

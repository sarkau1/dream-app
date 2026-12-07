import type { DreamInput } from '../types/dream'

// Unsaved DreamForm (and ThoughtForm) contents, kept in localStorage so a dream typed half-awake survives a closed
// tab or a failed save. All drafts are cleared when the app's data is erased.
const PREFIX = 'dreamapp:draft:'

/**
 * What was being typed, plus the saved version of the dream it started from, so a draft left in
 * one tab can be recognised as out of date after the dream was edited in another.
 */
export interface Draft<T = DreamInput> {
  values: T
  /** null for drafts saved before this was tracked */
  base: T | null
}

export function draftKey(dreamId: string | null): string {
  return `${PREFIX}local:${dreamId ?? 'new'}`
}

/** Same prefix as dream drafts, so erasing the data clears these too. */
export function thoughtDraftKey(thoughtId: string | null): string {
  return `${PREFIX}local:thought:${thoughtId ?? 'new'}`
}

// Every accessor is wrapped: storage can throw in private windows or when site data is blocked,
// and a draft is a convenience that must never break writing a dream.
export function loadDraft<T = DreamInput>(key: string): Draft<T> | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Draft<T> | T
    // Older drafts were stored as the bare form values.
    return typeof parsed === 'object' && parsed !== null && 'values' in parsed
      ? (parsed as Draft<T>)
      : { values: parsed as T, base: null }
  } catch {
    return null
  }
}

export function saveDraft<T>(key: string, draft: Draft<T>) {
  try {
    localStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // Quota exceeded or storage blocked: nothing useful to do.
  }
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // Storage blocked: nothing to clear.
  }
}

export function clearAllDrafts() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // Storage blocked: nothing to clear.
  }
}

/** True when the saved dream changed after the draft was started (e.g. edited on another device). */
export function draftIsOutdated<T>(draft: Draft<T>, saved: T): boolean {
  return draft.base !== null && JSON.stringify(draft.base) !== JSON.stringify(saved)
}

/** Every draft, as stored (key → raw text), so a restore can keep them with its safety copy. */
export function allDrafts(): Record<string, string> {
  const drafts: Record<string, string> = {}
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PREFIX)) continue
      const raw = localStorage.getItem(key)
      if (raw !== null) drafts[key] = raw
    }
  } catch {
    // Storage blocked: there are no drafts to keep.
  }
  return drafts
}

/** Puts back drafts taken by allDrafts (only keys that are drafts). */
export function restoreDrafts(drafts: Record<string, string>) {
  try {
    for (const [key, raw] of Object.entries(drafts)) {
      if (key.startsWith(PREFIX) && typeof raw === 'string') localStorage.setItem(key, raw)
    }
  } catch {
    // Quota exceeded or storage blocked: nothing useful to do.
  }
}

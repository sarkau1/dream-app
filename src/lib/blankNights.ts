import { useCallback, useEffect, useState } from 'react'
import { attempt, getAll, onDataReplaced, put, remove, STORES } from './localDb'

// Nights the dreamer checked in but remembered nothing. Shown on the Progress calendar; never
// counted as a dream.

/** The blank nights ("YYYY-MM-DD"), and a way to mark or unmark one. */
export function useBlankNights() {
  const [nights, setNights] = useState<Set<string>>(new Set())

  useEffect(() => {
    let cancelled = false
    const load = () =>
      void getAll<{ night: string }>(STORES.blankNights)
        .then((rows) => {
          if (!cancelled) setNights(new Set(rows.map((row) => row.night)))
        })
        .catch(() => undefined)
    load()
    const stop = onDataReplaced(load)
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  const setBlank = useCallback(async (night: string, blank: boolean) => {
    const result = await attempt(() =>
      blank ? put(STORES.blankNights, { night }) : remove(STORES.blankNights, night),
    )
    if (!result.error) {
      setNights((prev) => {
        const next = new Set(prev)
        if (blank) next.add(night)
        else next.delete(night)
        return next
      })
    }
    return result
  }, [])

  return { nights, setBlank }
}

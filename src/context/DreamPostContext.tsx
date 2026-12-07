import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { removeDreamImages } from '../lib/dreamImages'
import { byDreamtOnDesc, searchBodies, summarize, toStored } from '../lib/dreamStore'
import { attempt, getAll, onDataReplaced, storageError, STORES, writeTogether } from '../lib/localDb'
import type { DreamNoteRecord } from '../lib/dreamNotes'
import { DreamPostContext, type DreamPostContextValue } from './useDreamPosts'
import type { DreamInput, DreamPost, ExportedDream } from '../types/dream'

/** Every dream on the device, loaded once and kept in memory: a journal is small enough. */
export function DreamPostProvider({ children }: { children: ReactNode }) {
  const [dreams, setDreams] = useState<DreamPost[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Read inside callbacks without making them change identity.
  const dreamsRef = useRef(dreams)
  useEffect(() => {
    dreamsRef.current = dreams
  })

  // State is only set once the read has finished, never synchronously.
  const refreshMyDreams = useCallback(
    () =>
      getAll<DreamPost>(STORES.dreams).then(
        (all) => {
          const next = all.sort(byDreamtOnDesc)
          dreamsRef.current = next
          setDreams(next)
          setError(null)
          setLoading(false)
        },
        (e: unknown) => {
          setError(storageError(e))
          setLoading(false)
        },
      ),
    [],
  )

  useEffect(() => {
    void refreshMyDreams()
    // A restore or import replaces everything.
    return onDataReplaced(() => void refreshMyDreams())
  }, [refreshMyDreams])

  const save = useCallback(async (dream: DreamPost) => {
    const result = await attempt(() =>
      writeTogether([STORES.dreams], (os) => os(STORES.dreams).put(dream)),
    )
    if (!result.error) {
      // The ref is updated now, not after the next render, so a getDream() straight after a save
      // (the detail page does one) sees the saved version rather than the one it replaced.
      const next = [...dreamsRef.current.filter((d) => d.id !== dream.id), dream].sort(byDreamtOnDesc)
      dreamsRef.current = next
      setDreams(next)
    }
    return result
  }, [])

  const createDream = useCallback(
    (input: DreamInput) =>
      save(toStored(input, crypto.randomUUID(), new Date().toISOString(), input.imagePath ?? null)),
    [save],
  )

  const updateDream = useCallback(
    async (id: string, input: DreamInput) => {
      const existing = dreamsRef.current.find((dream) => dream.id === id)
      if (!existing) return { error: 'That dream no longer exists.' }
      // A write that leaves the picture out (undefined) keeps the one it had.
      const imagePath = input.imagePath === undefined ? (existing.imagePath ?? null) : input.imagePath
      return save(toStored(input, id, existing.createdAt, imagePath))
    },
    [save],
  )

  const deleteDream = useCallback(async (id: string) => {
    const existing = dreamsRef.current.find((dream) => dream.id === id)
    const result = await attempt(() =>
      writeTogether([STORES.dreams, STORES.notes], (os) => {
        os(STORES.dreams).delete(id)
        os(STORES.notes).delete(id)
      }),
    )
    if (result.error) return result
    void removeDreamImages([existing?.imagePath])
    const next = dreamsRef.current.filter((dream) => dream.id !== id)
    dreamsRef.current = next
    setDreams(next)
    return result
  }, [])

  const getDream = useCallback(async (id: string) => {
    // Straight from memory once loaded; the first page load may still be reading.
    const fromMemory = dreamsRef.current.find((dream) => dream.id === id)
    if (fromMemory) return { dream: fromMemory, error: null }
    try {
      const all = await getAll<DreamPost>(STORES.dreams)
      return { dream: all.find((dream) => dream.id === id) ?? null, error: null }
    } catch (e) {
      return { dream: null, error: storageError(e) }
    }
  }, [])

  const searchMyDreamBodies = useCallback(
    async (query: string) => ({ ids: searchBodies(dreamsRef.current, query), error: null }),
    [],
  )

  const exportMyDreams = useCallback(async () => {
    try {
      const notes = new Map(
        (await getAll<DreamNoteRecord>(STORES.notes)).map((note) => [note.dreamId, note.body]),
      )
      const exported = [...dreamsRef.current].reverse().map((dream) => {
        const out: ExportedDream = { ...dream }
        const note = notes.get(dream.id)
        if (note) out.note = note
        return out
      })
      return { dreams: exported, error: null }
    } catch (e) {
      return { dreams: [], error: storageError(e) }
    }
  }, [])

  const myDreams = useMemo(() => dreams.map(summarize), [dreams])

  const value = useMemo<DreamPostContextValue>(
    () => ({
      createDream,
      updateDream,
      deleteDream,
      getDream,
      searchMyDreamBodies,
      exportMyDreams,
      myDreams,
      loadingMyDreams: loading,
      myDreamsError: error,
      refreshMyDreams,
    }),
    [
      createDream,
      updateDream,
      deleteDream,
      getDream,
      searchMyDreamBodies,
      exportMyDreams,
      myDreams,
      loading,
      error,
      refreshMyDreams,
    ],
  )

  return <DreamPostContext.Provider value={value}>{children}</DreamPostContext.Provider>
}

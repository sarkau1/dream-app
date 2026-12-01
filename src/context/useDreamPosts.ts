import { createContext, useContext } from 'react'
import type { DreamInput, DreamPost, DreamSummary, ExportedDream } from '../types/dream'

type Result = Promise<{ error: string | null }>

// Lives apart from DreamPostProvider so that file only exports a component (keeps fast refresh working).
export interface DreamPostContextValue {
  createDream: (input: DreamInput) => Result
  updateDream: (id: string, input: DreamInput) => Result
  deleteDream: (id: string) => Result
  getDream: (id: string) => Promise<{ dream: DreamPost | null; error: string | null }>
  /** Ids of the dreams whose full text contains `query` (case-insensitive). */
  searchMyDreamBodies: (query: string) => Promise<{ ids: string[]; error: string | null }>
  exportMyDreams: () => Promise<{ dreams: ExportedDream[]; error: string | null }>
  /** Every dream, newest night first, with a preview instead of the full text. */
  myDreams: DreamSummary[]
  loadingMyDreams: boolean
  myDreamsError: string | null
  refreshMyDreams: () => Promise<void>
}

export const DreamPostContext = createContext<DreamPostContextValue | undefined>(undefined)

export function useDreamPosts() {
  const ctx = useContext(DreamPostContext)
  if (!ctx) throw new Error('useDreamPosts must be used within a DreamPostProvider')
  return ctx
}

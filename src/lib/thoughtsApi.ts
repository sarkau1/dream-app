import { attempt, get, getAll, put, remove, storageError, STORES } from './localDb'
import type { Thought, ThoughtInput } from '../types/thought'

// Reads and writes the Diary's thoughts on this device.

const trimmed = (input: ThoughtInput): ThoughtInput => ({
  title: input.title.trim(),
  body: input.body.trim(),
  kind: input.kind,
  tags: input.tags,
  writtenOn: input.writtenOn,
})

/** Every thought, newest day first. */
export async function fetchThoughts() {
  try {
    const thoughts = await getAll<Thought>(STORES.thoughts)
    thoughts.sort((a, b) =>
      a.writtenOn !== b.writtenOn ? (a.writtenOn < b.writtenOn ? 1 : -1) : b.createdAt.localeCompare(a.createdAt),
    )
    return { thoughts, error: null }
  } catch (error) {
    return { thoughts: [] as Thought[], error: storageError(error) }
  }
}

export async function fetchThought(id: string) {
  try {
    return { thought: (await get<Thought>(STORES.thoughts, id)) ?? null, error: null }
  } catch (error) {
    return { thought: null, error: storageError(error) }
  }
}

export async function createThought(input: ThoughtInput) {
  const thought: Thought = { ...trimmed(input), id: crypto.randomUUID(), createdAt: new Date().toISOString() }
  const result = await attempt(() => put(STORES.thoughts, thought))
  return { id: result.error ? null : thought.id, error: result.error }
}

export async function updateThought(id: string, input: ThoughtInput) {
  try {
    const existing = await get<Thought>(STORES.thoughts, id)
    if (!existing) return { error: 'That thought could not be found. It may already be gone.' }
    await put(STORES.thoughts, { ...existing, ...trimmed(input) })
    return { error: null }
  } catch (error) {
    return { error: storageError(error) }
  }
}

export function deleteThought(id: string) {
  return attempt(() => remove(STORES.thoughts, id))
}

import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { addDays, todayLocal } from './dates'
import { addHabit, deleteHabit, fetchHabits, setArchived, setCheck } from './habitsApi'
import { dumpAll, eraseAll, getAll, loadAll, STORES } from './localDb'
import { createThought, fetchThoughts, updateThought } from './thoughtsApi'
import { fetchNote, saveNote } from './dreamNotes'

beforeEach(async () => {
  await eraseAll()
})

const habit = { name: 'Read', emoji: '📖', days: [0, 1, 2, 3, 4, 5, 6] }

describe('habits on the device', () => {
  it('saves a habit and its ticks, and reads them back', async () => {
    const today = todayLocal()
    const { habit: saved, error } = await addHabit(habit, 1, today)
    expect(error).toBeNull()
    expect((await setCheck(saved!.id, today, true)).error).toBeNull()

    const loaded = await fetchHabits()
    expect(loaded.habits).toHaveLength(1)
    expect(loaded.habits![0].name).toBe('Read')
    expect(loaded.checks.get(saved!.id)?.has(today)).toBe(true)

    await setCheck(saved!.id, today, false)
    expect((await fetchHabits()).checks.get(saved!.id)).toBeUndefined()
  })

  it('only lets today and yesterday be ticked', async () => {
    const today = todayLocal()
    const { habit: saved } = await addHabit(habit, 1, today)
    expect((await setCheck(saved!.id, addDays(today, -1), true)).error).toBeNull()
    expect((await setCheck(saved!.id, addDays(today, -2), true)).error).toMatch(/today and yesterday/)
    expect((await setCheck(saved!.id, addDays(today, 1), true)).error).toMatch(/today and yesterday/)
  })

  it('won’t stop a habit from a day in the past', async () => {
    const { habit: saved } = await addHabit(habit, 1, todayLocal())
    expect((await setArchived(saved!.id, addDays(todayLocal(), -5))).error).toMatch(/not from a day in the past/)
    expect((await setArchived(saved!.id, todayLocal())).error).toBeNull()
  })

  it('deletes a habit together with its ticks', async () => {
    const { habit: saved } = await addHabit(habit, 1, todayLocal())
    await setCheck(saved!.id, todayLocal(), true)
    await deleteHabit(saved!.id)
    expect(await getAll(STORES.habits)).toHaveLength(0)
    expect(await getAll(STORES.habitChecks)).toHaveLength(0)
  })
})

describe('diary and notes on the device', () => {
  it('creates, edits and lists thoughts', async () => {
    const input = { title: ' Idea ', body: 'Build a boat.', kind: 'Idea' as const, tags: [], writtenOn: todayLocal() }
    const { id } = await createThought(input)
    await updateThought(id!, { ...input, body: 'Build a bigger boat.' })
    const { thoughts } = await fetchThoughts()
    expect(thoughts).toHaveLength(1)
    expect(thoughts[0]).toMatchObject({ title: 'Idea', body: 'Build a bigger boat.' })
  })

  it('saves a note and removes it when cleared', async () => {
    await saveNote('d1', '  About water.  ')
    expect((await fetchNote('d1')).note).toBe('About water.')
    await saveNote('d1', '   ')
    expect((await fetchNote('d1')).note).toBe('')
  })
})

describe('replacing everything', () => {
  it('restores a dump exactly, and merging keeps what was there', async () => {
    await createThought({ title: 'A', body: 'a', kind: null, tags: [], writtenOn: todayLocal() })
    const snapshot = await dumpAll()

    await eraseAll()
    expect(await getAll(STORES.thoughts)).toHaveLength(0)

    await loadAll(snapshot)
    expect(await getAll(STORES.thoughts)).toHaveLength(1)

    await loadAll({ blankNights: [{ night: '2026-01-01' }] }, { merge: true })
    expect(await getAll(STORES.thoughts)).toHaveLength(1)
    expect(await getAll(STORES.blankNights)).toHaveLength(1)
  })
})

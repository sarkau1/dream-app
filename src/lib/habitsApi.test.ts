import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { addDays, todayLocal } from './dates'
import { EVERY_DAY } from './habits'
import { addHabit, fetchHabits, markReplaced, setArchived, updateHabit } from './habitsApi'
import { eraseAll } from './localDb'

beforeEach(async () => {
  await eraseAll()
})

const input = { name: 'Run', emoji: null, days: EVERY_DAY }

describe('updateHabit', () => {
  it('keeps the old days for the days before the change', async () => {
    const today = todayLocal()
    const { habit } = await addHabit(input, 1, addDays(today, -10))
    const result = await updateHabit(habit!.id, { ...input, days: [6] })
    expect(result.error).toBeNull()
    expect(result.habit!.days).toEqual([6])
    expect(result.habit!.daysHistory).toEqual([{ until: today, days: EVERY_DAY }])
    const { habits } = await fetchHabits()
    expect(habits![0].daysHistory).toEqual([{ until: today, days: EVERY_DAY }])
  })
})

describe('setArchived', () => {
  it('refuses a stop day in the future or before the habit started', async () => {
    const today = todayLocal()
    const { habit } = await addHabit(input, 1, today)
    expect((await setArchived(habit!.id, addDays(today, 1))).error).toMatch(/today/)
    expect((await setArchived(habit!.id, addDays(today, -1))).error).toMatch(/before the day it started/)
    expect((await setArchived(habit!.id, today)).error).toBeNull()
  })

  it('marks a habit replaced on restart, and only stopped habits can be replaced', async () => {
    const today = todayLocal()
    const { habit: a } = await addHabit(input, 1, addDays(today, -3))
    const { habit: b } = await addHabit({ ...input, name: 'Read' }, 2, addDays(today, -3))
    expect((await markReplaced(a!.id)).error).toMatch(/stopped/)
    await setArchived(a!.id, today, true)
    await setArchived(b!.id, today)
    expect((await markReplaced(b!.id)).error).toBeNull()
    const { habits } = await fetchHabits()
    expect(habits!.map((h) => h.replaced)).toEqual([true, true])
  })
})

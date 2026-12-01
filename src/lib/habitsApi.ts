import { addDays, todayLocal } from './dates'
import type { Habit, HabitChecks } from './habits'
import { attempt, get, getAll, put, remove, storageError, STORES, writeTogether } from './localDb'

// Reads and writes the habits and their ticks on this device. The honesty rules the app is
// built around are checked here: a habit starts today, and only today and yesterday can be
// ticked, unticked or chosen as the day a habit stops.

type Result = Promise<{ error: string | null }>

export interface HabitCheckRecord {
  key: string
  habitId: string
  day: string
}

export const checkKey = (habitId: string, day: string) => `${habitId}|${day}`

/** Today or yesterday: the only days that can still be changed. */
function isOpenDay(day: string) {
  const today = todayLocal()
  return day <= today && day >= addDays(today, -1)
}

/** Every habit (stopped ones too, since their history still counts) and every tick. */
export async function fetchHabits() {
  try {
    const [habits, rows] = await Promise.all([
      getAll<Habit & { createdAt?: string }>(STORES.habits),
      getAll<HabitCheckRecord>(STORES.habitChecks),
    ])
    const checks: HabitChecks = new Map()
    for (const row of rows) {
      if (!checks.has(row.habitId)) checks.set(row.habitId, new Set())
      checks.get(row.habitId)!.add(row.day)
    }
    habits.sort((a, b) => a.sortOrder - b.sortOrder || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    return { habits: habits as Habit[], checks, error: null }
  } catch (error) {
    return { habits: null, checks: new Map() as HabitChecks, error: storageError(error) }
  }
}

export interface HabitInput {
  name: string
  emoji: string | null
  days: number[]
}

function validate(input: HabitInput): string | null {
  if (!input.name.trim()) return 'Give the habit a name.'
  if (input.days.length === 0) return 'Pick at least one day for the habit.'
  return null
}

export async function addHabit(input: HabitInput, sortOrder: number, today: string) {
  const invalid = validate(input)
  if (invalid) return { habit: null, error: invalid }
  const habit: Habit & { createdAt: string } = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    emoji: input.emoji,
    days: input.days,
    sortOrder,
    createdOn: today,
    archivedOn: null,
    createdAt: new Date().toISOString(),
  }
  const result = await attempt(() => put(STORES.habits, habit))
  return { habit: result.error ? null : (habit as Habit), error: result.error }
}

async function change(id: string, changes: Partial<Habit>): Result {
  try {
    const habit = await get<Habit>(STORES.habits, id)
    if (!habit) return { error: 'That habit could not be found. It may already be gone.' }
    await put(STORES.habits, { ...habit, ...changes })
    return { error: null }
  } catch (error) {
    return { error: storageError(error) }
  }
}

export async function updateHabit(id: string, input: HabitInput): Result {
  const invalid = validate(input)
  if (invalid) return { error: invalid }
  return change(id, { name: input.name.trim(), emoji: input.emoji, days: input.days })
}

/** Stop a habit from `day`, or bring it back with null. */
export async function setArchived(id: string, day: string | null): Result {
  if (day !== null && day < addDays(todayLocal(), -1)) {
    return { error: 'A habit can only be stopped from today, not from a day in the past.' }
  }
  return change(id, { archivedOn: day })
}

/** Erases the habit and every tick; stopping it (setArchived) is the way that keeps the record. */
export async function deleteHabit(id: string): Result {
  try {
    const ticks = (await getAll<HabitCheckRecord>(STORES.habitChecks)).filter((row) => row.habitId === id)
    await writeTogether([STORES.habits, STORES.habitChecks], (os) => {
      os(STORES.habits).delete(id)
      for (const tick of ticks) os(STORES.habitChecks).delete(tick.key)
    })
    return { error: null }
  } catch (error) {
    return { error: storageError(error) }
  }
}

/** Saves a new order: `ids` first to last. Only habits whose position changed are written. */
export async function saveOrder(ids: string[], current: Map<string, number>): Result {
  const changed = ids
    .map((id, index) => ({ id, sortOrder: index + 1 }))
    .filter(({ id, sortOrder }) => current.get(id) !== sortOrder)
  try {
    const habits = await getAll<Habit>(STORES.habits)
    const byId = new Map(habits.map((habit) => [habit.id, habit]))
    await writeTogether([STORES.habits], (os) => {
      for (const { id, sortOrder } of changed) {
        const habit = byId.get(id)
        if (habit) os(STORES.habits).put({ ...habit, sortOrder })
      }
    })
    return { error: null }
  } catch (error) {
    return { error: storageError(error) }
  }
}

export async function setCheck(habitId: string, day: string, done: boolean): Result {
  if (!isOpenDay(day)) return { error: 'Only today and yesterday can be ticked off.' }
  const key = checkKey(habitId, day)
  return attempt(() =>
    done ? put<HabitCheckRecord>(STORES.habitChecks, { key, habitId, day }) : remove(STORES.habitChecks, key),
  )
}

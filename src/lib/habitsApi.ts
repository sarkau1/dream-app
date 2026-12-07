import { addDays, todayLocal } from './dates'
import { withNewDays, type Habit, type HabitChecks } from './habits'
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

const NOT_FOUND = 'That habit could not be found. It may already be gone.'

async function change(id: string, changes: (habit: Habit) => Partial<Habit> | string) {
  try {
    const habit = await get<Habit>(STORES.habits, id)
    if (!habit) return { habit: null, error: NOT_FOUND }
    const changed = changes(habit)
    if (typeof changed === 'string') return { habit: null, error: changed }
    const next = { ...habit, ...changed }
    await put(STORES.habits, next)
    return { habit: next as Habit, error: null }
  } catch (error) {
    return { habit: null, error: storageError(error) }
  }
}

/**
 * Saves a habit's name, emoji and days. A change of days applies from today on: the old ones are
 * kept for the days before (see withNewDays), so editing can't rewrite the record.
 */
export async function updateHabit(id: string, input: HabitInput) {
  const invalid = validate(input)
  if (invalid) return { habit: null, error: invalid }
  return change(id, (habit) => ({
    name: input.name.trim(),
    emoji: input.emoji,
    days: input.days,
    daysHistory: withNewDays(habit, input.days, todayLocal()),
  }))
}

/**
 * Stop a habit from `day` (today or yesterday, and not before it started), or bring it back with
 * null. `replaced` marks it as replaced by a fresh copy, which leaves it out of view (currentRun).
 */
export async function setArchived(id: string, day: string | null, replaced = false): Result {
  const today = todayLocal()
  if (day !== null && day < addDays(today, -1)) {
    return { error: 'A habit can only be stopped from today, not from a day in the past.' }
  }
  if (day !== null && day > today) return { error: 'A habit can only be stopped from today.' }
  const { error } = await change(id, (habit) => {
    if (day !== null && day < habit.createdOn) return 'A habit can’t be stopped before the day it started.'
    return day === null ? { archivedOn: null, replaced: false } : { archivedOn: day, replaced }
  })
  return { error }
}

/** Marks a stopped habit as replaced by a fresh copy ("Start again"), leaving it out of view. */
export async function markReplaced(id: string): Result {
  const { error } = await change(id, (habit) =>
    habit.archivedOn === null ? 'Only a stopped habit can be started again.' : { replaced: true },
  )
  return { error }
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

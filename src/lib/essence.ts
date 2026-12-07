import { addDays } from './dates'
import { countsTickOn, habitsDueOn, type Habit, type HabitChecks } from './habits'

/** Earned for every habit ticked off. */
export const ESSENCE_PER_HABIT = 1
/** A bonus on top for a day on which every habit due that day was ticked. */
export const ESSENCE_PERFECT_DAY = 10

/** Whether every habit due on `day` was ticked, and at least one was due. */
export function isPerfectDay(habits: Habit[], checks: HabitChecks, day: string): boolean {
  const due = habitsDueOn(habits, day)
  return due.length > 0 && due.every((habit) => checks.get(habit.id)?.has(day) ?? false)
}

/** The Essence one new tick earns: a point, plus the bonus if it completes the day. */
export function essenceForTick(habits: Habit[], checksAfter: HabitChecks, day: string): number {
  return ESSENCE_PER_HABIT + (isPerfectDay(habits, checksAfter, day) ? ESSENCE_PERFECT_DAY : 0)
}

/**
 * Dream Essence is worked out from the habit ticks rather than stored as a counter, so it's
 * always in step with them: only today and yesterday can be ticked, so past days can't be filled
 * in for Essence, and unticking a habit takes its Essence back.
 */
export function essenceFromHabits(habits: Habit[], checks: HabitChecks, today: string): number {
  if (habits.length === 0) return 0
  let ticks = 0
  for (const habit of habits) {
    for (const day of checks.get(habit.id) ?? []) {
      if (day <= today && countsTickOn(habit, day)) ticks++
    }
  }
  let day = habits.reduce((first, habit) => (habit.createdOn < first ? habit.createdOn : first), today)
  let perfectDays = 0
  for (; day <= today; day = addDays(day, 1)) {
    if (isPerfectDay(habits, checks, day)) perfectDays++
  }
  return ticks * ESSENCE_PER_HABIT + perfectDays * ESSENCE_PERFECT_DAY
}

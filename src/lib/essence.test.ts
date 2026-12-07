import { describe, expect, it } from 'vitest'
import { ESSENCE_PER_HABIT, ESSENCE_PERFECT_DAY, essenceForTick, essenceFromHabits, isPerfectDay } from './essence'
import { EVERY_DAY, type Habit, type HabitChecks } from './habits'

// 2026-09-28 is a Monday; "today" is Wednesday 2026-09-30.
const TODAY = '2026-09-30'

function habit(id: string, overrides: Partial<Habit> = {}): Habit {
  return {
    id,
    name: id,
    emoji: null,
    days: EVERY_DAY,
    sortOrder: 0,
    createdOn: '2026-09-28',
    archivedOn: null,
    ...overrides,
  }
}

const checks = (entries: Record<string, string[]>): HabitChecks =>
  new Map(Object.entries(entries).map(([id, days]) => [id, new Set(days)]))

describe('isPerfectDay', () => {
  it('needs every habit due that day ticked', () => {
    const habits = [habit('a'), habit('b')]
    expect(isPerfectDay(habits, checks({ a: [TODAY], b: [TODAY] }), TODAY)).toBe(true)
    expect(isPerfectDay(habits, checks({ a: [TODAY] }), TODAY)).toBe(false)
    expect(isPerfectDay(habits, checks({}), TODAY)).toBe(false)
  })

  it('ignores habits not scheduled that day', () => {
    // Monday only; today is a Wednesday.
    const habits = [habit('a'), habit('mondays', { days: [0] })]
    expect(isPerfectDay(habits, checks({ a: [TODAY] }), TODAY)).toBe(true)
  })

  it('is never perfect with nothing due', () => {
    expect(isPerfectDay([habit('mondays', { days: [0] })], checks({}), TODAY)).toBe(false)
  })
})

describe('essenceFromHabits', () => {
  it('gives a point per tick plus a bonus for each fully completed day', () => {
    const habits = [habit('a'), habit('b')]
    const ticks = checks({
      a: ['2026-09-28', '2026-09-29', TODAY],
      b: ['2026-09-28', TODAY],
    })
    // Five ticks; Monday and Wednesday complete, Tuesday half done.
    expect(essenceFromHabits(habits, ticks, TODAY)).toBe(5 * ESSENCE_PER_HABIT + 2 * ESSENCE_PERFECT_DAY)
  })

  it('is zero with no habits or no ticks', () => {
    expect(essenceFromHabits([], checks({}), TODAY)).toBe(0)
    expect(essenceFromHabits([habit('a')], checks({}), TODAY)).toBe(0)
  })

  it('keeps counting days completed before a habit was stopped', () => {
    const habits = [habit('a', { archivedOn: '2026-09-29' })]
    expect(essenceFromHabits(habits, checks({ a: ['2026-09-28'] }), TODAY)).toBe(
      ESSENCE_PER_HABIT + ESSENCE_PERFECT_DAY,
    )
  })

  it('doesn’t count ticks after a habit was stopped', () => {
    const habits = [habit('a', { archivedOn: '2026-09-28' }), habit('b')]
    // b alone makes Tuesday perfect; a stopped on Monday, so its Tuesday tick is after that. (A
    // tick on the stop day itself counts; see below.)
    expect(essenceFromHabits(habits, checks({ a: ['2026-09-29'], b: ['2026-09-29'] }), TODAY)).toBe(
      ESSENCE_PER_HABIT + ESSENCE_PERFECT_DAY,
    )
  })
})

describe('essenceForTick', () => {
  it('is a point, or a point plus the bonus when it completes the day', () => {
    const habits = [habit('a'), habit('b')]
    expect(essenceForTick(habits, checks({ a: [TODAY] }), TODAY)).toBe(ESSENCE_PER_HABIT)
    expect(essenceForTick(habits, checks({ a: [TODAY], b: [TODAY] }), TODAY)).toBe(
      ESSENCE_PER_HABIT + ESSENCE_PERFECT_DAY,
    )
  })
})

describe('schedule changes and stopping (review fix)', () => {
  it('does not turn past days perfect by narrowing the days', () => {
    // Every day until today, Mondays only from today; Tue 09-29 was missed.
    const h = habit('a', { days: [0], daysHistory: [{ until: TODAY, days: EVERY_DAY }] })
    expect(isPerfectDay([h], checks({ a: ['2026-09-28'] }), '2026-09-29')).toBe(false)
    expect(essenceFromHabits([h], checks({ a: ['2026-09-28'] }), TODAY)).toBe(ESSENCE_PER_HABIT + ESSENCE_PERFECT_DAY)
  })

  it('keeps the Essence of a tick made on the day the habit stopped', () => {
    const h = habit('a', { createdOn: TODAY, archivedOn: TODAY })
    expect(essenceFromHabits([h], checks({ a: [TODAY] }), TODAY)).toBe(ESSENCE_PER_HABIT)
  })
})

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Habit, HabitChecks } from '../lib/habits'
import { fetchHabits } from '../lib/habitsApi'
import { onDataReplaced } from '../lib/localDb'
import { HabitsContext } from './useHabits'

/**
 * The habits and ticks, loaded once and shared: the Habits page edits them and the nav bar
 * derives Dream Essence from them.
 */
export function HabitsProvider({ children }: { children: ReactNode }) {
  const [habits, setHabits] = useState<Habit[] | null>(null)
  const [checks, setChecks] = useState<HabitChecks>(new Map())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = () =>
      void fetchHabits().then((result) => {
        if (cancelled) return
        setHabits(result.habits)
        setChecks(result.checks)
        setError(result.error)
      })
    load()
    // A restore or import replaces everything.
    const stop = onDataReplaced(load)
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  const value = useMemo(
    () => ({ habits, checks, error, setHabits, setChecks, setError }),
    [habits, checks, error],
  )
  return <HabitsContext.Provider value={value}>{children}</HabitsContext.Provider>
}

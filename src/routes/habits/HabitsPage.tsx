import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import EssencePop from '../../components/EssencePop'
import { FormError } from '../../components/TextField'
import { useHabits } from '../../context/useHabits'
import { todayLocal } from '../../lib/dates'
import { essenceForTick } from '../../lib/essence'
import { currentRun, type Habit, type HabitChecks } from '../../lib/habits'
import {
  addHabit,
  deleteHabit,
  fetchHabits,
  markReplaced,
  saveOrder,
  setArchived,
  setCheck,
  updateHabit,
  type HabitInput,
} from '../../lib/habitsApi'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useToday } from '../../lib/useToday'
import DiaryTab from './DiaryTab'
import MirrorTab from './MirrorTab'
import TodayTab from './TodayTab'

type Tab = 'today' | 'mirror' | 'diary'

const TABS: { value: Tab; label: string; icon: string }[] = [
  { value: 'today', label: 'Today', icon: '✓' },
  { value: 'mirror', label: 'Mirror', icon: '🪞' },
  { value: 'diary', label: 'Diary', icon: '✎' },
]

function withCheck(checks: HabitChecks, habitId: string, day: string, done: boolean): HabitChecks {
  const next = new Map(checks)
  const days = new Set(next.get(habitId) ?? [])
  if (done) days.add(day)
  else days.delete(day)
  next.set(habitId, days)
  return next
}

/**
 * Dusk: tick habits off on Today, see the honest numbers in the Mirror, and write in the Diary.
 * Kept on the device, like the journal. Built phone-first: big rows, a tab bar at the bottom
 * of the screen.
 */
export default function HabitsPage() {
  useDocumentTitle('Dusk')
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const tab: Tab = tabParam === 'mirror' || tabParam === 'diary' ? tabParam : 'today'
  // Loaded once for the whole app (see HabitsProvider): the nav bar's Dream Essence needs them too.
  const { habits, checks, error, setHabits, setChecks, setError } = useHabits()
  // The Essence the last tick earned; `key` is bumped on each tick to replay the pop.
  const [essencePop, setEssencePop] = useState<{ key: number; amount: number } | null>(null)
  // Moves on at midnight and when the app comes back, so ticks land on the right day.
  const today = useToday()
  // Habits replaced by a fresh copy (a restart or "Start again") are left out of Today and the
  // Mirror. They still count for Dream Essence, which works from every habit.
  const shown = useMemo(() => (habits ? currentRun(habits) : null), [habits])

  const chooseTab = (value: Tab) =>
    setSearchParams(value === 'today' ? {} : { tab: value }, { replace: true })

  // Ticks show straight away and are undone if saving fails.
  const toggle = useCallback(
    async (habit: Habit, day: string) => {
      const done = !(checks.get(habit.id)?.has(day) ?? false)
      const next = withCheck(checks, habit.id, day, done)
      if (done && habits) {
        const amount = essenceForTick(habits, next, day)
        setEssencePop((prev) => ({ key: (prev?.key ?? 0) + 1, amount }))
      }
      setChecks((prev) => withCheck(prev, habit.id, day, done))
      setError(null)
      const result = await setCheck(habit.id, day, done)
      if (result.error) {
        setChecks((prev) => withCheck(prev, habit.id, day, !done))
        setError(result.error)
      }
    },
    [checks, habits, setChecks, setError],
  )

  async function add(input: HabitInput) {
    const nextOrder = Math.max(0, ...(habits ?? []).map((h) => h.sortOrder)) + 1
    const result = await addHabit(input, nextOrder, todayLocal())
    if (result.habit) setHabits((prev) => [...(prev ?? []), result.habit!])
    return { error: result.error }
  }

  async function edit(habit: Habit, input: HabitInput) {
    const result = await updateHabit(habit.id, input)
    const saved = result.habit
    if (saved) setHabits((prev) => (prev ?? []).map((h) => (h.id === saved.id ? saved : h)))
    return { error: result.error }
  }

  async function archive(habit: Habit) {
    const day = todayLocal()
    const result = await setArchived(habit.id, day)
    if (!result.error) {
      setHabits((prev) => (prev ?? []).map((h) => (h.id === habit.id ? { ...h, archivedOn: day } : h)))
    }
    return result
  }

  // Starting a stopped habit again makes a fresh one: un-stopping the old one would count every
  // day in between as missed, and its record should stay as it was. The old one is marked as
  // replaced, so the two don't both show.
  async function restore(habit: Habit) {
    const result = await add({ name: habit.name, emoji: habit.emoji, days: habit.days })
    if (result.error) return result
    const replaced = await markReplaced(habit.id)
    if (!replaced.error) {
      setHabits((prev) => (prev ?? []).map((h) => (h.id === habit.id ? { ...h, replaced: true } : h)))
    }
    return replaced
  }

  // Shown in the new order straight away; put back if saving fails.
  async function reorder(ids: string[]) {
    const before = habits ?? []
    const position = new Map(ids.map((id, index) => [id, index + 1]))
    setHabits(before.map((h) => (position.has(h.id) ? { ...h, sortOrder: position.get(h.id)! } : h)))
    const result = await saveOrder(ids, new Map(before.map((h) => [h.id, h.sortOrder])))
    if (result.error) {
      setHabits(before)
      setError(result.error)
    }
  }

  // Starting over after a slip, for a clean run at 100%. Each running habit is stopped today and
  // a fresh copy starts today, so streaks and rates begin again; the old record is kept but left
  // out of view (see currentRun), and essence already earned stays earned. A habit added today has no past to keep, so
  // only today's ticks are cleared. Reloaded afterwards so a half-failed restart shows as it is.
  async function restart() {
    if (!habits) return { error: 'Your habits are still loading. Try again in a moment.' }
    const day = todayLocal()
    const results = await Promise.all(
      habits
        .filter((h) => h.archivedOn === null)
        .map(async (h) => {
          if (h.createdOn === day) {
            return checks.get(h.id)?.has(day) ? setCheck(h.id, day, false) : { error: null }
          }
          const stopped = await setArchived(h.id, day, true)
          if (stopped.error) return stopped
          return addHabit({ name: h.name, emoji: h.emoji, days: h.days }, h.sortOrder, day)
        }),
    )
    const reloaded = await fetchHabits()
    setHabits(reloaded.habits)
    setChecks(reloaded.checks)
    setEssencePop(null)
    const error = results.find((r) => r.error)?.error ?? reloaded.error
    setError(error)
    return { error }
  }

  async function remove(habit: Habit) {
    const result = await deleteHabit(habit.id)
    if (!result.error) setHabits((prev) => (prev ?? []).filter((h) => h.id !== habit.id))
    return result
  }

  return (
    // Room at the bottom for the phone tab bar.
    <div className="mx-auto max-w-xl space-y-6 pb-24 md:pb-0">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-moon-100">Dusk</h1>
          <p className="mt-1 text-sm text-moon-400">Promises to yourself, an honest mirror, and a diary.</p>
        </div>
        {/* Wider screens: tabs up here. Phones get the bar at the bottom. */}
        <div role="tablist" aria-label="Dusk view" className="hidden rounded-full border border-midnight-700 bg-midnight-900/70 p-1 md:flex">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => chooseTab(t.value)}
              className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                tab === t.value ? 'bg-nebula-500 text-white' : 'text-moon-400 hover:text-moon-100'
              }`}
            >
              <span aria-hidden>{t.icon}</span> {t.label}
            </button>
          ))}
        </div>
      </header>

      <FormError message={error} />

      {/* What the last tick earned. The total is derived from the ticks (see lib/essence). */}
      {essencePop && (
        <div className="flex justify-center" role="status">
          <EssencePop key={essencePop.key} amount={essencePop.amount} />
        </div>
      )}

      {/* The diary doesn't need the habits, so it never waits for them. */}
      {tab === 'diary' ? (
        <DiaryTab />
      ) : shown === null ? (
        <div className="space-y-3" aria-label="Loading habits">
          <div className="h-44 animate-pulse rounded-3xl bg-midnight-900/70" />
          <div className="h-16 animate-pulse rounded-2xl bg-midnight-900/70" />
          <div className="h-16 animate-pulse rounded-2xl bg-midnight-900/70" />
        </div>
      ) : tab === 'today' ? (
        <TodayTab
          habits={shown}
          checks={checks}
          today={today}
          onToggle={toggle}
          onAdd={add}
          onEdit={edit}
          onStop={archive}
          onDelete={remove}
          onReorder={reorder}
          onRestart={restart}
        />
      ) : (
        <MirrorTab
          habits={shown}
          checks={checks}
          today={today}
          onEdit={edit}
          onArchive={archive}
          onRestore={restore}
          onDelete={remove}
        />
      )}

      <nav
        role="tablist"
        aria-label="Dusk view"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-midnight-700/70 bg-midnight-950/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden"
      >
        <div className="mx-auto flex max-w-xl">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => chooseTab(t.value)}
              className={`relative flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors ${
                tab === t.value ? 'text-moon-100' : 'text-moon-500'
              }`}
            >
              {tab === t.value && (
                <span className="absolute top-0 h-0.5 w-12 rounded-full bg-gradient-to-r from-nebula-400 to-aurora-400" aria-hidden />
              )}
              <span className="text-xl" aria-hidden>
                {t.icon}
              </span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

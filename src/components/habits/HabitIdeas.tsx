import { useState } from 'react'
import { HABIT_IDEAS } from '../../lib/habitIdeas'
import type { HabitInput } from '../../lib/habitsApi'

/**
 * One-tap habit ideas, grouped. Ideas already among the running habits are left out, and the list
 * stays open after a pick so several can be added in a row.
 */
export default function HabitIdeas({
  taken,
  onAdd,
}: {
  /** Names of the habits already running, compared case-insensitively. */
  taken: string[]
  onAdd: (input: HabitInput) => Promise<{ error: string | null }>
}) {
  const [adding, setAdding] = useState<string | null>(null)
  const takenSet = new Set(taken.map((name) => name.trim().toLowerCase()))
  const groups = HABIT_IDEAS.map(({ group, ideas }) => ({
    group,
    ideas: ideas.filter((idea) => !takenSet.has(idea.name.toLowerCase())),
  })).filter(({ ideas }) => ideas.length > 0)

  if (groups.length === 0) return null

  async function pick(idea: HabitInput) {
    setAdding(idea.name)
    await onAdd(idea)
    setAdding(null)
  }

  return (
    <div className="space-y-4">
      {groups.map(({ group, ideas }) => (
        <div key={group} className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-widest text-moon-500">{group}</p>
          <div className="flex flex-wrap gap-2">
            {ideas.map((idea) => (
              <button
                key={idea.name}
                type="button"
                disabled={adding !== null}
                onClick={() => void pick(idea)}
                className="min-h-11 rounded-full border border-midnight-700 bg-midnight-900/70 px-4 text-sm text-moon-300 transition hover:border-nebula-400/60 hover:text-moon-100 active:scale-95 disabled:opacity-60"
              >
                <span aria-hidden>{idea.emoji}</span> {idea.name}
                <span className="ml-1.5 text-nebula-300" aria-hidden>
                  {adding === idea.name ? '…' : '+'}
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

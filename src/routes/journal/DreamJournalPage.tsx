import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useDreamPosts } from '../../context/useDreamPosts'
import { useBlankNights } from '../../lib/blankNights'
import { formatDreamMonth, todayLocal } from '../../lib/dates'
import { useDreamImageUrls } from '../../lib/dreamImages'
import type { DreamSummary } from '../../types/dream'
import { primaryButtonClass, secondaryButtonClass } from '../../styles/ui'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import DreamCardSkeleton from '../../components/DreamCardSkeleton'
import { FormError } from '../../components/TextField'
import JournalEntry, { BlankNightEntry } from './JournalEntry'

const NEW_JOURNAL_DREAM = '/dreams/new'

/** One line on the timeline: a dream, or a night with nothing recalled. */
type TimelineItem = { kind: 'dream'; dream: DreamSummary } | { kind: 'blank'; night: string }

const itemDay = (item: TimelineItem) => (item.kind === 'dream' ? item.dream.dreamtOn : item.night)

function countLabel(dreams: number, blanks: number) {
  const parts = []
  if (dreams > 0) parts.push(`${dreams} ${dreams === 1 ? 'dream' : 'dreams'}`)
  if (blanks > 0) parts.push(`${blanks} no recall`)
  return parts.join(' · ')
}

/** The one-tap button for mornings with nothing to write: logs last night as no recall. */
function NoRecallButton({ marked, onToggle }: { marked: boolean; onToggle: () => Promise<void> }) {
  const [saving, setSaving] = useState(false)
  return (
    <button
      type="button"
      disabled={saving}
      aria-pressed={marked}
      onClick={async () => {
        setSaving(true)
        await onToggle()
        setSaving(false)
      }}
      className={`shrink-0 ${secondaryButtonClass} ${marked ? 'border-moon-500/60 text-moon-100' : ''}`}
    >
      <span aria-hidden>☁</span> {marked ? 'No recall logged · Undo' : 'No dream recalled'}
    </button>
  )
}
// Cards rendered at first and per "Show more", so a years-long journal doesn't render at once.
const PAGE_SIZE = 30
// Wait this long after typing stops before also searching the full text of every dream.
const SEARCH_DELAY_MS = 300

function mostCommon(values: string[]): string | null {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  let best: string | null = null
  let bestCount = 0
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value
      bestCount = count
    }
  }
  return best
}

export default function DreamJournalPage() {
  useDocumentTitle('Dawn')
  const { myDreams, loadingMyDreams, myDreamsError, searchMyDreamBodies } = useDreamPosts()
  const { nights, setBlank } = useBlankNights()
  const [blankError, setBlankError] = useState<string | null>(null)
  const today = todayLocal()

  async function toggleBlank(night: string, blank: boolean) {
    setBlankError(null)
    const { error } = await setBlank(night, blank)
    setBlankError(error)
  }
  // ?q= prefills the search, e.g. when a symbol is clicked in the Dream Web.
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  // The list only holds each dream's opening text, so matches deeper in a dream are looked up
  // separately. Tagged with the query they answer so a stale answer is never applied.
  const [bodyMatches, setBodyMatches] = useState<{ needle: string; ids: Set<string> } | null>(null)
  const needle = query.trim().toLowerCase()

  useEffect(() => {
    if (needle.length < 2) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      const { ids } = await searchMyDreamBodies(needle)
      if (!cancelled) setBodyMatches({ needle, ids: new Set(ids) })
    }, SEARCH_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [needle, searchMyDreamBodies])

  const stats = useMemo(
    () => ({
      thisMonth: myDreams.filter((dream) => dream.dreamtOn.startsWith(todayLocal().slice(0, 7))).length,
      topMood: mostCommon(myDreams.flatMap((dream) => (dream.mood ? [dream.mood] : []))),
      topSymbol: mostCommon(
        myDreams.flatMap((dream) => dream.symbols.map((symbol) => symbol.toLowerCase())),
      ),
    }),
    [myDreams],
  )

  const matches = useMemo(() => {
    const deepMatches = bodyMatches?.needle === needle ? bodyMatches.ids : null
    return myDreams.filter(
      (dream) =>
        !needle ||
          deepMatches?.has(dream.id) ||
          [dream.title, dream.preview, dream.mood ?? '', ...dream.symbols].some((text) =>
            text.toLowerCase().includes(needle),
          ),
    )
  }, [myDreams, needle, bodyMatches])

  // Dreams and no-recall nights on one timeline, newest night first; a night's dreams come before
  // its no-recall mark. A search only looks for dreams.
  const items = useMemo(() => {
    const list: TimelineItem[] = matches.map((dream) => ({ kind: 'dream', dream }))
    if (!needle) {
      for (const night of nights) list.push({ kind: 'blank', night })
      list.sort((a, b) => {
        const da = itemDay(a)
        const db = itemDay(b)
        if (da !== db) return da < db ? 1 : -1
        return a.kind === b.kind ? 0 : a.kind === 'dream' ? -1 : 1
      })
    }
    return list
  }, [matches, nights, needle])

  // Counts per month over every item, so a month cut off by "Show more" still shows its total.
  const monthTotals = useMemo(() => {
    const totals = new Map<string, { dreams: number; blanks: number }>()
    for (const item of items) {
      const month = formatDreamMonth(itemDay(item))
      const total = totals.get(month) ?? { dreams: 0, blanks: 0 }
      if (item.kind === 'dream') total.dreams++
      else total.blanks++
      totals.set(month, total)
    }
    return totals
  }, [items])

  const monthGroups = useMemo(() => {
    const groups = new Map<string, TimelineItem[]>()
    for (const item of items.slice(0, visibleCount)) {
      const month = formatDreamMonth(itemDay(item))
      groups.set(month, [...(groups.get(month) ?? []), item])
    }
    return [...groups]
  }, [items, visibleCount])

  // Thumbnails, signed once for every picture on screen rather than one request per card.
  const { urls: imageUrls, reload: reloadImage } = useDreamImageUrls(
    monthGroups.flatMap(([, group]) =>
      group.map((item) => (item.kind === 'dream' ? item.dream.imagePath : null)),
    ),
    { thumbnails: true },
  )

  const statItems = [
    { label: 'Dreams', value: myDreams.length },
    { label: 'This month', value: stats.thisMonth },
    { label: 'Top mood', value: stats.topMood ?? '—' },
    { label: 'Top symbol', value: stats.topSymbol ?? '—' },
  ]

  let content
  if (myDreamsError) {
    content = <FormError message={myDreamsError} />
  } else if (loadingMyDreams && myDreams.length === 0) {
    content = <DreamCardSkeleton label="Opening your journal..." />
  } else if (myDreams.length === 0 && nights.size === 0) {
    content = (
      <div className="rounded-3xl border border-midnight-700/60 bg-gradient-to-b from-midnight-900/80 to-transparent px-6 py-12 text-center">
        <p className="font-serif text-5xl text-nebula-200/80" aria-hidden>
          ☾
        </p>
        <p className="mt-4 font-serif text-2xl text-moon-100">The first page is blank</p>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-moon-400">
          Write a dream down the moment you wake, before it fades. It stays on this device,
          just for you.
        </p>
        <Link to={NEW_JOURNAL_DREAM} className={`mt-6 ${primaryButtonClass}`}>
          Write your first dream
        </Link>
      </div>
    )
  } else {
    content = (
      <>
        <dl className="grid grid-cols-2 divide-midnight-700/70 rounded-2xl border border-midnight-700/60 bg-midnight-900/40 sm:grid-cols-4 sm:divide-x">
          {statItems.map((item) => (
            <div key={item.label} className="px-4 py-3 text-center sm:py-4">
              <dt className="text-[11px] tracking-[0.2em] text-moon-500 uppercase">{item.label}</dt>
              <dd className="mt-1 truncate font-serif text-xl text-moon-100 capitalize">{item.value}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search your journal</span>
            <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-moon-500" aria-hidden>
              ⌕
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setVisibleCount(PAGE_SIZE)
              }}
              placeholder="Search titles, text, moods, symbols…"
              className="min-h-11 w-full rounded-full border border-midnight-700/70 bg-midnight-900/60 py-2 pr-4 pl-10 text-base text-moon-100 placeholder:text-moon-500 transition-colors focus:border-nebula-400/60 focus:ring-2 focus:ring-nebula-400/20 focus:outline-none sm:text-sm"
            />
          </label>
        </div>

        {monthGroups.length === 0 && (
          <p className="py-8 text-center font-serif text-lg text-moon-400 italic">No dreams match.</p>
        )}

        {monthGroups.map(([month, monthItems]) => (
          <section key={month} className="space-y-4">
            <h2 className="flex items-baseline gap-3">
              <span className="font-serif text-2xl text-moon-100">{month}</span>
              <span className="text-xs tracking-widest text-moon-500 uppercase">
                {countLabel(monthTotals.get(month)?.dreams ?? 0, monthTotals.get(month)?.blanks ?? 0)}
              </span>
            </h2>
            {/* The timeline: a faint line between the dates and the entries (see JournalEntry). */}
            <ul className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[3.75rem] before:w-px before:bg-gradient-to-b before:from-nebula-400/50 before:via-midnight-600 before:to-transparent sm:before:left-[4.75rem]">
              {monthItems.map((item) =>
                item.kind === 'blank' ? (
                  <BlankNightEntry
                    key={`blank:${item.night}`}
                    night={item.night}
                    onUndo={() => void toggleBlank(item.night, false)}
                  />
                ) : (
                  <JournalEntry
                    key={item.dream.id}
                    dream={item.dream}
                    imageUrl={item.dream.imagePath ? imageUrls.get(item.dream.imagePath) : null}
                    onImageError={() => {
                      if (item.dream.imagePath) reloadImage(item.dream.imagePath)
                    }}
                  />
                ),
              )}
            </ul>
          </section>
        ))}

        {items.length > visibleCount && (
          <button
            type="button"
            onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            className="min-h-11 w-full rounded-full border border-midnight-700/70 text-sm text-moon-400 transition-colors hover:border-nebula-400/40 hover:text-moon-100"
          >
            Show more ({items.length - visibleCount} left)
          </button>
        )}
      </>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-midnight-700/60 pb-6">
        <div>
          <p className="text-xs tracking-[0.3em] text-nebula-300/80 uppercase">Sleeping life</p>
          <h1 className="mt-2 font-serif text-4xl text-moon-100 sm:text-5xl">Dream Journal</h1>
          <p className="mt-2 text-sm text-moon-400">Every dream you remember, kept on this device.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <NoRecallButton marked={nights.has(today)} onToggle={() => toggleBlank(today, !nights.has(today))} />
          <Link to={NEW_JOURNAL_DREAM} className={`shrink-0 ${primaryButtonClass}`}>
            <span aria-hidden>✎</span> Write a dream
          </Link>
        </div>
      </header>

      <FormError message={blankError} />
      {content}
    </div>
  )
}

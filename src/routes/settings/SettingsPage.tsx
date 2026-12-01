import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import TextField, { FormError } from '../../components/TextField'
import { useDreamPosts } from '../../context/useDreamPosts'
import { useHabits } from '../../context/useHabits'
import { createBackup, eraseEverything, readBackup, restoreBackup, type BackupSummary } from '../../lib/backup'
import { todayLocal } from '../../lib/dates'
import { essenceFromHabits } from '../../lib/essence'
import { downloadFile, dreamsToMarkdown } from '../../lib/exportDreams'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useSubmit } from '../../lib/useSubmit'
import {
  cardClass,
  dangerButtonClass,
  dangerOutlineButtonClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../../styles/ui'

const sectionClass = `space-y-4 p-6 ${cardClass}`

function SectionHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div>
      <h2 className="text-lg font-medium text-moon-100">{title}</h2>
      {children && <p className="mt-1 text-sm text-moon-400">{children}</p>}
    </div>
  )
}

function Done({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-sm text-aurora-300">
      {children}
    </p>
  )
}

function BackupSection() {
  const submit = useSubmit()

  async function handleBackup() {
    await submit.run(async () => {
      const text = await createBackup()
      downloadFile(`dusk-and-dawn-backup-${todayLocal()}.json`, text, 'application/json')
      return { error: null }
    })
  }

  return (
    <section className={sectionClass}>
      <SectionHeading title="Back up">
        Saves everything (dreams, notes, pictures, habits and the diary) to one file. Keep it
        somewhere safe, like your cloud drive or email: if this phone is lost or the browser’s data
        is cleared, the backup is the only copy.
      </SectionHeading>
      <FormError message={submit.error} />
      {submit.done && <Done>Backup saved. Check your downloads.</Done>}
      <button type="button" onClick={handleBackup} disabled={submit.pending} className={primaryButtonClass}>
        {submit.pending ? 'Preparing…' : 'Download a backup'}
      </button>
    </section>
  )
}

function RestoreSection() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ file: Parameters<typeof restoreBackup>[0]; summary: BackupSummary } | null>(
    null,
  )
  const submit = useSubmit()

  async function handlePick(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    setPending(null)
    await submit.run(async () => {
      try {
        setPending(readBackup(await picked.text()))
        return { error: null }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      }
    })
  }

  async function handleRestore() {
    if (!pending) return
    const ok = await submit.run(async () => {
      try {
        await restoreBackup(pending.file)
        return { error: null }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      }
    })
    if (ok) setPending(null)
  }

  const madeOn = pending?.summary.exportedAt
    ? new Date(pending.summary.exportedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'an unknown date'

  return (
    <section className={sectionClass}>
      <SectionHeading title="Restore a backup">
        Replaces everything on this device with what’s in a backup file.
      </SectionHeading>
      <input ref={inputRef} type="file" accept="application/json,.json" onChange={handlePick} className="hidden" />
      <FormError message={submit.error} />
      {pending ? (
        <div className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-400/5 p-4">
          <p className="text-sm text-moon-200">
            This backup is from {madeOn}, with {pending.summary.dreams} dreams, {pending.summary.habits} habits
            and {pending.summary.thoughts} diary entries. Restoring it replaces what’s on this device now.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={handleRestore} disabled={submit.pending} className={dangerButtonClass}>
              {submit.pending ? 'Restoring…' : 'Replace and restore'}
            </button>
            <button type="button" onClick={() => setPending(null)} className={secondaryButtonClass}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          {submit.done && <Done>Restored.</Done>}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={submit.pending}
            className={secondaryButtonClass}
          >
            {submit.pending ? 'Reading…' : 'Choose a backup file…'}
          </button>
        </>
      )}
    </section>
  )
}

function ImportSection() {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [progress, setProgress] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const submit = useSubmit()

  async function handleImport(e: FormEvent) {
    e.preventDefault()
    setResult(null)
    await submit.run(async () => {
      try {
        // Loaded only now: the online client isn't needed anywhere else.
        const { importFromCloud } = await import('../../lib/cloudImport')
        const r = await importFromCloud(email.trim(), password, setProgress)
        setPassword('')
        setOpen(false)
        setResult(
          `Brought over ${r.dreams} dreams, ${r.habits} habits, ${r.thoughts} diary entries and ${r.pictures} pictures.` +
            (r.missingPictures > 0 ? ` ${r.missingPictures} pictures couldn’t be downloaded.` : ''),
        )
        return { error: null }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      } finally {
        setProgress(null)
      }
    })
  }

  return (
    <section className={sectionClass}>
      <SectionHeading title="Bring over your old account">
        Used the online version of Dusk &amp; Dawn? Sign in once to copy your dreams, notes, pictures,
        habits and diary onto this device. Your email and password are only used for this and aren’t
        saved. Running it again won’t make duplicates.
      </SectionHeading>
      {result && <Done>{result}</Done>}
      {open ? (
        <form onSubmit={handleImport} className="space-y-3">
          <TextField
            id="import-email"
            label="Email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={setEmail}
          />
          <TextField
            id="import-password"
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={setPassword}
          />
          <FormError message={submit.error} />
          {progress && <p className="text-sm text-moon-400">{progress}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={submit.pending} className={primaryButtonClass}>
              {submit.pending ? 'Copying…' : 'Copy to this device'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                submit.reset()
              }}
              disabled={submit.pending}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={secondaryButtonClass}>
          Sign in to import…
        </button>
      )}
    </section>
  )
}

function MarkdownSection() {
  const { exportMyDreams } = useDreamPosts()
  const submit = useSubmit()

  async function handleExport() {
    await submit.run(async () => {
      const { dreams, error } = await exportMyDreams()
      if (error) return { error }
      const today = todayLocal()
      downloadFile(`dream-journal-${today}.md`, dreamsToMarkdown(dreams, today), 'text/markdown')
      return { error: null }
    })
  }

  return (
    <section className={sectionClass}>
      <SectionHeading title="Download your journal">
        Every dream and note as a readable Markdown document. This is for reading or printing; use a
        backup to move your data.
      </SectionHeading>
      <FormError message={submit.error} />
      <button type="button" onClick={handleExport} disabled={submit.pending} className={secondaryButtonClass}>
        {submit.pending ? 'Preparing…' : 'Download as Markdown'}
      </button>
    </section>
  )
}

// Typing this is the confirmation, so nothing can be erased by a stray tap.
const ERASE_CONFIRMATION = 'erase'

function EraseSection({ dreamCount }: { dreamCount: number }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const submit = useSubmit()
  const confirmed = typed.trim().toLowerCase() === ERASE_CONFIRMATION

  async function handleErase(e: FormEvent) {
    e.preventDefault()
    if (!confirmed) return
    const ok = await submit.run(async () => {
      try {
        await eraseEverything()
        return { error: null }
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) }
      }
    })
    if (ok) {
      setOpen(false)
      setTyped('')
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6">
      <div>
        <h2 className="text-lg font-medium text-rose-300">Erase everything</h2>
        <p className="mt-1 text-sm text-moon-400">
          Deletes all {dreamCount} dreams, every note, picture, habit and diary entry from this device.
          This can’t be undone, so download a backup first if you want to keep anything.
        </p>
      </div>
      {submit.done && !open && <Done>Everything was erased.</Done>}
      {open ? (
        <form onSubmit={handleErase} className="space-y-3">
          <TextField
            id="erase-confirm"
            label={
              <>
                Type <strong className="text-rose-300">{ERASE_CONFIRMATION}</strong> to confirm
              </>
            }
            autoComplete="off"
            value={typed}
            onChange={setTyped}
          />
          <FormError message={submit.error} />
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={submit.pending || !confirmed} className={dangerButtonClass}>
              {submit.pending ? 'Erasing…' : 'Erase everything'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setTyped('')
                submit.reset()
              }}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={dangerOutlineButtonClass}>
          Erase everything…
        </button>
      )}
    </section>
  )
}

// The import needs the old online database's address, which is only set where it existed.
const canImport = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)

export default function SettingsPage() {
  useDocumentTitle('Settings')
  const { myDreams, loadingMyDreams } = useDreamPosts()
  const { habits, checks } = useHabits()

  const stillLoading = loadingMyDreams && myDreams.length === 0
  const stats = [
    { label: 'Dreams', value: myDreams.length },
    { label: 'Lucid', value: myDreams.filter((dream) => dream.mood === 'Lucid').length },
    { label: 'Habits', value: habits === null ? '…' : habits.filter((h) => h.archivedOn === null).length },
    { label: '✦ Essence', value: habits === null ? '…' : essenceFromHabits(habits, checks, todayLocal()) },
  ]

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-moon-100">Settings</h1>
        <p className="mt-1 text-sm text-moon-400">
          Everything you write is kept only on this device. Nothing is sent anywhere.
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className={`p-3 ${cardClass}`}>
            <dt className="text-xs text-moon-500">{stat.label}</dt>
            <dd className="mt-1 text-lg font-semibold text-moon-100">{stillLoading ? '…' : stat.value}</dd>
          </div>
        ))}
      </dl>

      <BackupSection />
      <RestoreSection />
      {canImport && <ImportSection />}
      <MarkdownSection />
      <EraseSection dreamCount={myDreams.length} />
    </div>
  )
}

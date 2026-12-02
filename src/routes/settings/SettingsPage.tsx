import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import BackupButton from '../../components/BackupButton'
import TextField, { FormError } from '../../components/TextField'
import { useDreamPosts } from '../../context/useDreamPosts'
import { useHabits } from '../../context/useHabits'
import { checkPin, hasPin, PIN_PATTERN, removePin, setPin } from '../../lib/appLock'
import { eraseEverything, readBackup, restoreBackup, type Backup } from '../../lib/backup'
import { lastBackupAt, markBackedUp } from '../../lib/backupReminder'
import { todayLocal } from '../../lib/dates'
import { discardSafetyCopy, getSafetyCopy, type SafetyCopy } from '../../lib/safetyCopy'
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

function formatWhen(iso: string | number) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function BackupSection() {
  const [lastBackup, setLastBackup] = useState(lastBackupAt)

  return (
    <section id="backup" className={sectionClass}>
      <SectionHeading title="Back up">
        Saves everything (dreams, notes, pictures, habits and the diary) to one file. Keep it
        somewhere safe, like your cloud drive or email: if this phone is lost or the browser’s data
        is cleared, the backup is the only copy.
      </SectionHeading>
      <p className="text-sm text-moon-400">
        {lastBackup === null ? 'No backup made on this device yet.' : `Last backup: ${formatWhen(lastBackup)}.`}
      </p>
      <BackupButton
        label="Make a backup"
        onBackedUp={() => {
          markBackedUp()
          setLastBackup(lastBackupAt())
        }}
      />
    </section>
  )
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function RestoreSection({ onRestored }: { onRestored: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Backup | null>(null)
  const [restored, setRestored] = useState(false)
  const submit = useSubmit()

  async function handlePick(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    setPending(null)
    setRestored(false)
    await submit.run(async () => {
      try {
        setPending(await readBackup(picked))
        return { error: null }
      } catch (error) {
        return { error: errorText(error) }
      }
    })
  }

  async function handleRestore() {
    if (!pending) return
    const ok = await submit.run(async () => {
      try {
        await restoreBackup(pending)
        return { error: null }
      } catch (error) {
        return { error: errorText(error) }
      }
    })
    if (ok) {
      setPending(null)
      setRestored(true)
      onRestored()
    }
  }

  const madeOn = pending?.summary.exportedAt ? formatWhen(pending.summary.exportedAt) : 'an unknown date'

  return (
    <section className={sectionClass}>
      <SectionHeading title="Restore a backup">
        Replaces everything on this device with what’s in a backup file. What’s here now is kept as a
        safety copy first, so a restore can be undone.
      </SectionHeading>
      <input ref={inputRef} type="file" accept="application/json,.json" onChange={handlePick} className="hidden" />
      <FormError message={submit.error} />
      {pending ? (
        <div className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-400/5 p-4">
          <p className="text-sm text-moon-200">
            This backup is from {madeOn}, with {pending.summary.dreams} dreams, {pending.summary.habits} habits
            and {pending.summary.thoughts} diary entries. Restoring it replaces what’s on this device now.
          </p>
          {pending.skipped > 0 && (
            <p className="text-sm text-amber-300">
              {pending.skipped === 1 ? '1 entry is' : `${pending.skipped} entries are`} damaged or incomplete
              and will be left out.
            </p>
          )}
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
          {restored && <Done>Restored.</Done>}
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

/** Shown while a safety copy from the last restore exists: undo it, keep it as a file, or let it go. */
function UndoRestoreSection({ copy, onChange }: { copy: SafetyCopy; onChange: () => void }) {
  const submit = useSubmit()

  async function handleUndo() {
    if (!window.confirm('Put back what was on this device before the last restore? What’s here now is replaced.')) {
      return
    }
    const ok = await submit.run(async () => {
      try {
        await restoreBackup(await readBackup(copy.blob), { safetyCopy: false })
        await discardSafetyCopy()
        return { error: null }
      } catch (error) {
        return { error: errorText(error) }
      }
    })
    if (ok) onChange()
  }

  async function handleDiscard() {
    const ok = await submit.run(async () => {
      try {
        await discardSafetyCopy()
        return { error: null }
      } catch (error) {
        return { error: errorText(error) }
      }
    })
    if (ok) onChange()
  }

  return (
    <section className={`${sectionClass} border-amber-400/30`}>
      <SectionHeading title="Undo the last restore">
        Before restoring on {formatWhen(copy.takenAt)}, what was on this device was kept as a safety
        copy. Put it back, save it as a backup file, or remove it to free the space.
      </SectionHeading>
      <FormError message={submit.error} />
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={handleUndo} disabled={submit.pending} className={primaryButtonClass}>
          {submit.pending ? 'Working…' : 'Undo restore'}
        </button>
        <button
          type="button"
          onClick={() => downloadFile(`dusk-and-dawn-safety-copy-${todayLocal()}.json`, copy.blob, 'application/json')}
          disabled={submit.pending}
          className={secondaryButtonClass}
        >
          Download it
        </button>
        <button type="button" onClick={handleDiscard} disabled={submit.pending} className={dangerOutlineButtonClass}>
          Remove it
        </button>
      </div>
    </section>
  )
}

type PinMode = null | 'set' | 'change' | 'off'

function PinSection() {
  const [locked, setLocked] = useState(hasPin)
  const [mode, setMode] = useState<PinMode>(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const submit = useSubmit()

  function open(newMode: PinMode) {
    setMode(newMode)
    setCurrent('')
    setNext('')
    setRepeat('')
    setMessage(null)
    submit.reset()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (mode !== 'off') {
      if (!PIN_PATTERN.test(next)) return submit.fail('Use 4 to 8 digits.')
      if (next !== repeat) return submit.fail('The two PINs don’t match.')
    }
    const ok = await submit.run(async () => {
      try {
        if (mode !== 'set' && !(await checkPin(current))) return { error: 'Your current PIN isn’t right.' }
        if (mode === 'off') removePin()
        else await setPin(next)
        return { error: null }
      } catch (error) {
        return { error: errorText(error) }
      }
    })
    if (!ok) return
    setLocked(hasPin())
    setMessage(
      mode === 'off'
        ? 'The PIN is off.'
        : mode === 'set'
          ? 'PIN set. The app asks for it when it opens and after a minute away.'
          : 'PIN changed.',
    )
    setMode(null)
  }

  const pinField = (id: string, label: string, value: string, onChange: (value: string) => void) => (
    <TextField
      id={id}
      label={label}
      type="password"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      maxLength={8}
      value={value}
      onChange={(v) => onChange(v.replace(/\D/g, ''))}
    />
  )

  return (
    <section className={sectionClass}>
      <SectionHeading title="Lock with a PIN">
        Asks for a PIN when the app opens and after a minute in the background, so the journal stays
        private if someone picks up your phone. It doesn’t encrypt anything. A forgotten PIN can’t be
        recovered: the only way back in is erasing this device’s data, so keep a backup.
      </SectionHeading>
      {message && <Done>{message}</Done>}
      {mode ? (
        <form onSubmit={handleSubmit} className="max-w-xs space-y-3">
          {mode !== 'set' && pinField('pin-current', 'Current PIN', current, setCurrent)}
          {mode !== 'off' && pinField('pin-new', mode === 'set' ? 'PIN (4 to 8 digits)' : 'New PIN', next, setNext)}
          {mode !== 'off' && pinField('pin-repeat', 'Type it again', repeat, setRepeat)}
          <FormError message={submit.error} />
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={submit.pending}
              className={mode === 'off' ? dangerButtonClass : primaryButtonClass}
            >
              {mode === 'off' ? 'Turn off' : mode === 'set' ? 'Set PIN' : 'Change PIN'}
            </button>
            <button type="button" onClick={() => open(null)} className={secondaryButtonClass}>
              Cancel
            </button>
          </div>
        </form>
      ) : locked ? (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => open('change')} className={secondaryButtonClass}>
            Change PIN…
          </button>
          <button type="button" onClick={() => open('off')} className={dangerOutlineButtonClass}>
            Turn off…
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => open('set')} className={secondaryButtonClass}>
          Set a PIN…
        </button>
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

  // The safety copy from the last restore, if there is one.
  const [safetyCopy, setSafetyCopy] = useState<SafetyCopy | null>(null)
  const loadSafetyCopy = useCallback(() => {
    getSafetyCopy()
      .then((copy) => setSafetyCopy(copy ?? null))
      .catch(() => setSafetyCopy(null))
  }, [])
  useEffect(loadSafetyCopy, [loadSafetyCopy])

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
      <RestoreSection onRestored={loadSafetyCopy} />
      {safetyCopy && <UndoRestoreSection copy={safetyCopy} onChange={loadSafetyCopy} />}
      {canImport && <ImportSection />}
      <PinSection />
      <MarkdownSection />
      <EraseSection dreamCount={myDreams.length} />
    </div>
  )
}

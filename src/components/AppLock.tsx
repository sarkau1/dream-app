import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { eraseEverything } from '../lib/backup'
import { attemptUnlock, hasPin, removePin, RELOCK_AFTER_MS, waitBeforeAttempt } from '../lib/appLock'
import { dangerButtonClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../styles/ui'
import LogoMark from './Logo'
import TextField, { FormError } from './TextField'

// Puts the PIN screen (lib/appLock) in front of the app when it opens with a PIN set, and again
// when it comes back after RELOCK_AFTER_MS in the background. Until the first unlock the app isn't
// rendered at all; after that it stays mounted (unsaved typing and scroll position survive) but
// is hidden behind the lock screen and made inert.

function seconds(ms: number) {
  return Math.ceil(ms / 1000)
}

const ERASE_CONFIRMATION = 'erase'

function ForgotPin({ onBack, onErased }: { onBack: () => void; onErased: () => void }) {
  const [typed, setTyped] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirmed = typed.trim().toLowerCase() === ERASE_CONFIRMATION

  async function handleErase(e: FormEvent) {
    e.preventDefault()
    if (!confirmed) return
    setPending(true)
    try {
      await eraseEverything()
      removePin()
      onErased()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setPending(false)
    }
  }

  return (
    <form onSubmit={handleErase} className="space-y-4 text-left">
      <p className="text-sm text-moon-300">
        The PIN can’t be recovered. The only way back in is to erase everything on this device: every
        dream, note, picture, habit and diary entry. If you have a backup, you can restore it
        afterwards in Settings.
      </p>
      <TextField
        id="forgot-erase-confirm"
        label={
          <>
            Type <strong className="text-rose-300">{ERASE_CONFIRMATION}</strong> to erase and remove the PIN
          </>
        }
        autoComplete="off"
        value={typed}
        onChange={setTyped}
      />
      <FormError message={error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={!confirmed || pending} className={dangerButtonClass}>
          {pending ? 'Erasing…' : 'Erase everything'}
        </button>
        <button type="button" onClick={onBack} className={secondaryButtonClass}>
          Back
        </button>
      </div>
    </form>
  )
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [waitMs, setWaitMs] = useState(() => waitBeforeAttempt())
  const [forgot, setForgot] = useState(false)

  // Counts down a wait after too many wrong PINs.
  useEffect(() => {
    if (waitMs <= 0) return
    const timer = window.setTimeout(() => setWaitMs(waitBeforeAttempt()), 1000)
    return () => window.clearTimeout(timer)
  }, [waitMs])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!pin || checking) return
    setChecking(true)
    const result = await attemptUnlock(pin)
    setChecking(false)
    setPin('')
    if (result.ok) {
      onUnlock()
      return
    }
    setWaitMs(result.waitMs)
    setError('That PIN isn’t right.')
  }

  const waiting = waitMs > 0

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-title"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-midnight-950 px-4 py-10"
    >
      <div className="w-full max-w-sm space-y-6 text-center">
        <LogoMark className="mx-auto size-16" />
        <h1 id="lock-title" className="font-serif text-3xl text-moon-100">
          Dusk &amp; Dawn
        </h1>
        {forgot ? (
          <ForgotPin onBack={() => setForgot(false)} onErased={onUnlock} />
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="text-left">
              <label htmlFor="unlock-pin" className={labelClass}>
                Enter your PIN
              </label>
              <input
                id="unlock-pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                autoFocus
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                className={`${inputClass} text-center text-2xl tracking-[0.5em]`}
              />
            </div>
            <div aria-live="polite">
              {waiting ? (
                <p className="text-sm text-amber-300">Too many tries. Wait {seconds(waitMs)} seconds.</p>
              ) : (
                <FormError message={error} />
              )}
            </div>
            <button
              type="submit"
              disabled={waiting || checking || pin.length < 4}
              className={`w-full ${primaryButtonClass}`}
            >
              {checking ? 'Checking…' : 'Unlock'}
            </button>
            <button
              type="button"
              onClick={() => setForgot(true)}
              className="text-xs text-moon-500 transition-colors hover:text-moon-300"
            >
              Forgot your PIN?
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

export default function AppLock({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState(hasPin)
  const [opened, setOpened] = useState(() => !hasPin())
  // While the app is in the background with a PIN set, the journal is covered at once, so the
  // phone's app switcher snapshot (and the first frame on return) never shows it. Whether the PIN
  // is needed is decided on return.
  const [covered, setCovered] = useState(false)

  useEffect(() => {
    let hiddenAt: number | null = null
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = performance.now()
        // Render the cover now, not on React's schedule: the snapshot is taken right away.
        if (hasPin()) flushSync(() => setCovered(true))
      } else {
        if (hiddenAt !== null && performance.now() - hiddenAt >= RELOCK_AFTER_MS && hasPin()) setLocked(true)
        hiddenAt = null
        setCovered(false)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  return (
    <>
      {opened && (
        <div inert={locked} aria-hidden={locked || undefined}>
          {children}
        </div>
      )}
      {locked && (
        <LockScreen
          onUnlock={() => {
            setLocked(false)
            setOpened(true)
          }}
        />
      )}
      {covered && !locked && (
        <div aria-hidden className="fixed inset-0 z-[100] flex items-center justify-center bg-midnight-950">
          <LogoMark className="size-16" />
        </div>
      )}
    </>
  )
}

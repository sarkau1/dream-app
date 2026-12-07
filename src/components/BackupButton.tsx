import { useState } from 'react'
import { createBackup } from '../lib/backup'
import { todayLocal } from '../lib/dates'
import { downloadFile } from '../lib/exportDreams'
import { storageError } from '../lib/localDb'
import { isNativeApp, isShareCancelled, shareFile } from '../lib/native'
import { primaryButtonClass, secondaryButtonClass } from '../styles/ui'
import { FormError } from './TextField'

// Making a backup in two taps: the first prepares the file (which can take a moment with many
// pictures), the second hands it over. Sharing needs a fresh tap, which a share started after a
// long wait wouldn't have, so the file is ready before the choice is offered.
//
// On phones "Share" opens the share sheet, so the file goes straight to Google Drive, iCloud,
// email or a chat instead of getting lost in Downloads. In the Android app, where downloads
// don't work, the share sheet is the only way, and it includes saving to Files.

type State =
  | { step: 'idle' }
  | { step: 'preparing' }
  | { step: 'ready'; file: File }
  | { step: 'done'; how: 'shared' | 'downloaded' }

function canShare(file: File): boolean {
  if (isNativeApp) return true
  try {
    return typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true
  } catch {
    return false
  }
}

export default function BackupButton({
  onBackedUp,
  label = 'Back up now',
}: {
  /** Called once the backup was shared or downloaded. */
  onBackedUp: () => void
  label?: string
}) {
  const [state, setState] = useState<State>({ step: 'idle' })
  const [error, setError] = useState<string | null>(null)

  async function prepare() {
    setError(null)
    setState({ step: 'preparing' })
    try {
      const { blob } = await createBackup()
      const file = new File([blob], `dusk-and-dawn-backup-${todayLocal()}.json`, { type: 'application/json' })
      setState({ step: 'ready', file })
    } catch (e) {
      setError(storageError(e))
      setState({ step: 'idle' })
    }
  }

  async function share(file: File) {
    setError(null)
    try {
      if (isNativeApp) await shareFile(file.name, file, 'Dusk & Dawn backup')
      else await navigator.share({ files: [file], title: 'Dusk & Dawn backup' })
      setState({ step: 'done', how: 'shared' })
      onBackedUp()
    } catch (e) {
      // Closing the share sheet isn't a problem; anything else is worth saying.
      if (e instanceof DOMException && e.name === 'AbortError') return
      if (isNativeApp && isShareCancelled(e)) return
      setError(isNativeApp ? 'Couldn’t save the backup. Try again.' : 'Sharing didn’t work here. Use Download instead.')
    }
  }

  async function download(file: File) {
    const failed = await downloadFile(file.name, file, file.type)
    if (failed) {
      setError(failed)
      return
    }
    setState({ step: 'done', how: 'downloaded' })
    onBackedUp()
  }

  if (state.step === 'ready') {
    const shareable = canShare(state.file)
    return (
      <div className="space-y-3">
        <p className="text-sm text-moon-300">
          Your backup is ready ({Math.max(1, Math.round(state.file.size / 1024)).toLocaleString()} KB).
          {isNativeApp
            ? ' Save it to Files or your cloud drive, or send it by email.'
            : shareable
              ? ' Share it to your cloud drive or email, or save it on this device.'
              : ''}
        </p>
        <FormError message={error} />
        <div className="flex flex-wrap gap-3">
          {shareable && (
            <button type="button" onClick={() => share(state.file)} className={primaryButtonClass}>
              {isNativeApp ? 'Save or share…' : 'Share…'}
            </button>
          )}
          {!isNativeApp && (
            <button
              type="button"
              onClick={() => download(state.file)}
              className={shareable ? secondaryButtonClass : primaryButtonClass}
            >
              Download
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <FormError message={error} />
      {state.step === 'done' && (
        <p role="status" className="text-sm text-aurora-300">
          {state.how === 'shared'
            ? 'Backup shared. Keep it somewhere you won’t lose it.'
            : 'Backup saved. Check your downloads, and move it somewhere safe like your cloud drive.'}
        </p>
      )}
      <button
        type="button"
        onClick={prepare}
        disabled={state.step === 'preparing'}
        className={state.step === 'done' ? secondaryButtonClass : primaryButtonClass}
      >
        {state.step === 'preparing' ? 'Preparing…' : state.step === 'done' ? 'Make another backup' : label}
      </button>
    </div>
  )
}

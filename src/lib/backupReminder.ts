import { useEffect, useState } from 'react'
import { getAll, onDataReplaced, STORES } from './localDb'

// Everything lives only on this device, so a backup is the one copy that survives a lost phone or
// cleared browser data. The app remembers when the last one was made and nudges on the home page
// once it's getting old. Kept in localStorage: it's a per-device convenience, and losing it only
// means one reminder too many.

const LAST_BACKUP_KEY = 'dreamapp:last-backup'
const SNOOZE_KEY = 'dreamapp:backup-snoozed-until'
const DAY_MS = 24 * 60 * 60 * 1000

/** Days after the last backup before the reminder shows. */
export const REMIND_AFTER_DAYS = 7
/** Days of writing before the first reminder, for someone who has never backed up. */
export const FIRST_REMINDER_DAYS = 3
/** Days "Later" hides the reminder for. */
export const SNOOZE_DAYS = 3

function read(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function write(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // Storage blocked: the reminder just shows again.
  }
}

export function lastBackupAt(): number | null {
  return read(LAST_BACKUP_KEY)
}

export function markBackedUp(at = Date.now()) {
  write(LAST_BACKUP_KEY, at)
}

export function snoozeBackupReminder(now = Date.now()) {
  write(SNOOZE_KEY, now + SNOOZE_DAYS * DAY_MS)
}

/** Whole days between two times. */
export function daysBetween(from: number, to: number): number {
  return Math.floor((to - from) / DAY_MS)
}

/**
 * Whether to remind: there's something to lose, it hasn't been put off, and the last backup (or,
 * with none, the first entry) is old enough.
 */
export function isBackupDue({
  lastBackup,
  snoozedUntil,
  firstEntry,
  now,
}: {
  lastBackup: number | null
  snoozedUntil: number | null
  /** When the oldest dream, diary entry or habit was made; null with nothing on the device. */
  firstEntry: number | null
  now: number
}): boolean {
  if (firstEntry === null) return false
  if (snoozedUntil !== null && now < snoozedUntil) return false
  if (lastBackup !== null) return daysBetween(lastBackup, now) >= REMIND_AFTER_DAYS
  return daysBetween(firstEntry, now) >= FIRST_REMINDER_DAYS
}

/** When the oldest dream, diary entry or habit on the device was made, or null if there are none. */
async function firstEntryAt(): Promise<number | null> {
  const [dreams, thoughts, habits] = await Promise.all([
    getAll<{ createdAt?: string }>(STORES.dreams),
    getAll<{ createdAt?: string }>(STORES.thoughts),
    getAll<{ createdOn?: string }>(STORES.habits),
  ])
  const times = [
    ...dreams.map((row) => row.createdAt),
    ...thoughts.map((row) => row.createdAt),
    ...habits.map((row) => row.createdOn),
  ]
    .map((value) => (value ? Date.parse(value) : NaN))
    .filter(Number.isFinite)
  if (times.length > 0) return Math.min(...times)
  // Entries without a usable date still count as something to lose.
  return dreams.length + thoughts.length + habits.length > 0 ? Date.now() : null
}

/**
 * The home page's reminder: whether it's due, how many days since the last backup (null if there
 * has never been one), and ways to put it off or say a backup was made.
 */
export function useBackupReminder() {
  const [due, setDue] = useState(false)
  const [daysSinceBackup, setDaysSinceBackup] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    const check = () =>
      firstEntryAt()
        .then((firstEntry) => {
          if (cancelled) return
          const last = lastBackupAt()
          const now = Date.now()
          setDaysSinceBackup(last === null ? null : daysBetween(last, now))
          setDue(isBackupDue({ lastBackup: last, snoozedUntil: read(SNOOZE_KEY), firstEntry, now }))
        })
        .catch(() => {})
    void check()
    const stop = onDataReplaced(() => void check())
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  return {
    due,
    daysSinceBackup,
    snooze: () => {
      snoozeBackupReminder()
      setDue(false)
    },
    backedUp: () => {
      markBackedUp()
      setDaysSinceBackup(0)
      setDue(false)
    },
  }
}

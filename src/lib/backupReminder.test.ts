import { describe, expect, it } from 'vitest'
import { FIRST_REMINDER_DAYS, isBackupDue, REMIND_AFTER_DAYS } from './backupReminder'

const DAY = 24 * 60 * 60 * 1000
const now = Date.parse('2026-12-02T09:00:00Z')
const ago = (days: number) => now - days * DAY

describe('isBackupDue', () => {
  it('never reminds with nothing on the device', () => {
    expect(isBackupDue({ lastBackup: null, snoozedUntil: null, firstEntry: null, now })).toBe(false)
  })

  it('reminds someone who never backed up after a few days of writing', () => {
    const base = { lastBackup: null, snoozedUntil: null, now }
    expect(isBackupDue({ ...base, firstEntry: ago(FIRST_REMINDER_DAYS - 1) })).toBe(false)
    expect(isBackupDue({ ...base, firstEntry: ago(FIRST_REMINDER_DAYS) })).toBe(true)
  })

  it('reminds once the last backup is a week old', () => {
    const base = { snoozedUntil: null, firstEntry: ago(100), now }
    expect(isBackupDue({ ...base, lastBackup: ago(REMIND_AFTER_DAYS - 1) })).toBe(false)
    expect(isBackupDue({ ...base, lastBackup: ago(REMIND_AFTER_DAYS) })).toBe(true)
  })

  it('stays quiet while put off', () => {
    const base = { lastBackup: ago(30), firstEntry: ago(100), now }
    expect(isBackupDue({ ...base, snoozedUntil: now + DAY })).toBe(false)
    expect(isBackupDue({ ...base, snoozedUntil: now - 1 })).toBe(true)
  })
})

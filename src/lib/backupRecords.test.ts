import { describe, expect, it } from 'vitest'
import { checkRecord } from './backupRecords'

const base = { id: 'h', name: 'Run', createdOn: '2026-09-01', days: [6] }

describe('checkRecord for habits', () => {
  it('keeps a habit’s schedule history and replaced flag', () => {
    const row = { ...base, daysHistory: [{ until: '2026-09-28', days: [0, 1, 2, 3, 4, 5, 6] }], replaced: true }
    expect(checkRecord('habits', row)).toMatchObject({
      daysHistory: [{ until: '2026-09-28', days: [0, 1, 2, 3, 4, 5, 6] }],
      replaced: true,
    })
  })

  it('drops broken history entries and sorts the rest', () => {
    const row = {
      ...base,
      daysHistory: [{ until: '2026-09-20', days: [0, 9] }, { until: 'soon', days: [1] }, null, { until: '2026-09-10', days: [2] }],
    }
    expect((checkRecord('habits', row) as Record<string, unknown>).daysHistory).toEqual([
      { until: '2026-09-10', days: [2] },
      { until: '2026-09-20', days: [0] },
    ])
  })

  it('adds nothing to a habit from before these fields', () => {
    const checked = checkRecord('habits', base) as Record<string, unknown>
    expect('daysHistory' in checked).toBe(false)
    expect('replaced' in checked).toBe(false)
  })
})

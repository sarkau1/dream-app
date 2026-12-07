import { describe, expect, it } from 'vitest'
import { msUntilMidnight } from './useToday'

describe('msUntilMidnight', () => {
  it('counts to the next local midnight', () => {
    expect(msUntilMidnight(new Date(2026, 11, 7, 23, 59, 0))).toBe(60_000)
    expect(msUntilMidnight(new Date(2026, 11, 7, 0, 0, 0))).toBe(24 * 3600_000)
  })

  it('crosses the end of a month and a year', () => {
    expect(msUntilMidnight(new Date(2026, 11, 31, 23, 0, 0))).toBe(3600_000)
  })
})

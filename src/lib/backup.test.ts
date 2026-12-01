import { describe, expect, it } from 'vitest'
import { readBackup } from './backup'

describe('readBackup', () => {
  it('summarises a backup file', () => {
    const text = JSON.stringify({
      format: 'dusk-and-dawn-backup',
      version: 1,
      exportedAt: '2026-12-01T10:00:00Z',
      data: { dreams: [{}, {}], habits: [{}], thoughts: [] },
    })
    expect(readBackup(text).summary).toEqual({
      dreams: 2,
      habits: 1,
      thoughts: 0,
      exportedAt: '2026-12-01T10:00:00Z',
    })
  })

  it('rejects files that aren’t backups', () => {
    expect(() => readBackup('not json')).toThrow('isn’t a Dusk & Dawn backup')
    expect(() => readBackup(JSON.stringify({ dreams: [] }))).toThrow('isn’t a Dusk & Dawn backup')
  })

  it('rejects backups from a newer version of the app', () => {
    const text = JSON.stringify({ format: 'dusk-and-dawn-backup', version: 99, data: {} })
    expect(() => readBackup(text)).toThrow('newer version')
  })
})

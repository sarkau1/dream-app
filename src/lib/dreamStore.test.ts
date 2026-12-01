import { describe, expect, it } from 'vitest'
import { byDreamtOnDesc, searchBodies, summarize, toStored } from './dreamStore'

describe('toStored', () => {
  it('trims the text and keeps the id, time and picture', () => {
    const dream = toStored(
      { title: '  Flying ', body: ' Over the sea. ', mood: null, symbols: ['sea'], dreamtOn: '2026-11-30' },
      'd1',
      '2026-12-01T07:00:00Z',
      'img1',
    )
    expect(dream).toEqual({
      id: 'd1',
      createdAt: '2026-12-01T07:00:00Z',
      title: 'Flying',
      body: 'Over the sea.',
      mood: null,
      symbols: ['sea'],
      dreamtOn: '2026-11-30',
      imagePath: 'img1',
    })
  })
})

describe('summarize', () => {
  it('swaps the body for a preview', () => {
    const summary = summarize(toStored({ title: 'a', body: 'x'.repeat(1000), mood: null, symbols: [], dreamtOn: '2026-01-01' }, 'd', 't', null))
    expect(summary).not.toHaveProperty('body')
    expect(summary.preview).toHaveLength(400)
  })
})

describe('byDreamtOnDesc', () => {
  it('puts the latest night first, then the latest written', () => {
    const dreams = [
      { id: 'a', dreamtOn: '2026-01-01', createdAt: '2026-01-02T00:00:00Z' },
      { id: 'b', dreamtOn: '2026-01-03', createdAt: '2026-01-03T00:00:00Z' },
      { id: 'c', dreamtOn: '2026-01-01', createdAt: '2026-01-05T00:00:00Z' },
    ]
    expect([...dreams].sort(byDreamtOnDesc).map((d) => d.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('searchBodies', () => {
  it('finds text anywhere in a dream, ignoring case', () => {
    const dreams = [
      { id: 'a', body: 'A long walk. Then the LIGHTHOUSE.' },
      { id: 'b', body: 'Nothing here.' },
    ]
    expect(searchBodies(dreams, 'lighthouse')).toEqual(['a'])
    expect(searchBodies(dreams, '  ')).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { dreamsToMarkdown } from './exportDreams'
import type { DreamPost } from '../types/dream'

const dream: DreamPost = {
  id: 'd1',
  createdAt: '2026-09-24T07:00:00Z',
  title: 'The flooded library',
  body: 'Water up to the shelves.\nI could breathe under it.',
  mood: 'Lucid',
  symbols: ['water', 'books'],
  dreamtOn: '2026-09-23',
}

describe('dreamsToMarkdown', () => {
  it('writes a heading, the details and the full text for each dream', () => {
    const markdown = dreamsToMarkdown([dream], '2026-09-25')
    expect(markdown).toContain('Exported 2026-09-25 · 1 dreams')
    expect(markdown).toContain('## 2026-09-23 — The flooded library')
    expect(markdown).toContain('_Mood: Lucid · Signs: water, books_')
    expect(markdown).toContain('I could breathe under it.')
  })

  it('adds the private note under its dream', () => {
    const markdown = dreamsToMarkdown([{ ...dream, note: 'About my exams.' }], 'x')
    expect(markdown).toContain('### My notes\n\nAbout my exams.')
    expect(dreamsToMarkdown([dream], 'x')).not.toContain('My notes')
  })

  it('leaves out the details line when a dream has no mood or signs', () => {
    const markdown = dreamsToMarkdown([{ ...dream, mood: null, symbols: [] }], 'x')
    expect(markdown).not.toContain('_')
  })
})

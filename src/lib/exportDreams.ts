import type { ExportedDream } from '../types/dream'

/** A readable journal: one section per dream, oldest first, in plain Markdown. */
export function dreamsToMarkdown(dreams: ExportedDream[], exportedOn: string): string {
  const lines = [`# Dream journal`, '', `Exported ${exportedOn} · ${dreams.length} dreams`, '']
  for (const dream of dreams) {
    lines.push(`## ${dream.dreamtOn} — ${dream.title}`, '')
    const facts = [
      dream.mood && `Mood: ${dream.mood}`,
      dream.symbols.length > 0 && `Signs: ${dream.symbols.join(', ')}`,
    ].filter(Boolean)
    if (facts.length > 0) lines.push(`_${facts.join(' · ')}_`, '')
    lines.push(dream.body, '')
    if (dream.note) lines.push('### My notes', '', dream.note, '')
  }
  return lines.join('\n')
}

/** Hands the browser a file to save. */
export function downloadFile(filename: string, contents: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Some mobile browsers start the download after this returns; give them a moment.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

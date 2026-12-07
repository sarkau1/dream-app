import type { ExportedDream } from '../types/dream'
import { isNativeApp, isShareCancelled, shareFile } from './native'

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

/**
 * Hands the browser a file to save. In the Android app, where downloads don't work, it opens the
 * share sheet with the file instead (save to Files or Drive, email, ...). Resolves to an error
 * message if that fails, else null (closing the share sheet isn't an error).
 */
export async function downloadFile(filename: string, contents: BlobPart, type: string): Promise<string | null> {
  if (isNativeApp) {
    try {
      await shareFile(filename, new Blob([contents], { type }), filename)
    } catch (error) {
      if (!isShareCancelled(error)) return 'Couldn’t save the file. Try again.'
    }
    return null
  }
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Some mobile browsers start the download after this returns; give them a moment.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return null
}

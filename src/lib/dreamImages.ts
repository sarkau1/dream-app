import { useEffect, useState } from 'react'
import type { DreamInput } from '../types/dream'
import { get, put, remove, storageError, STORES } from './localDb'

// Pictures attached to dreams, kept on the device in the images store (lib/localDb). A dream's
// `imagePath` is the id of its picture there.

export interface StoredImage {
  id: string
  blob: Blob
  /** A small copy for the journal's thumbnails; null if it couldn't be made. */
  thumb: Blob | null
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
// Pictures are scaled down to this before saving: plenty for a phone screen, and light on storage.
const MAX_SIDE = 1600
// Each picture also gets a small copy for the journal's thumbnails.
const THUMB_SIDE = 320

/**
 * The picked file scaled down to at most MAX_SIDE pixels and re-encoded (WebP where the browser
 * can, else JPEG), so a 3 MB PNG from an image generator is saved as a few hundred KB; plus a
 * THUMB_SIDE copy for thumbnails.
 */
export async function prepareImage(
  file: File,
): Promise<{ blob: Blob | null; thumb: Blob | null; error: string | null }> {
  if (!file.type.startsWith('image/')) return { blob: null, thumb: null, error: 'Choose an image file.' }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return { blob: null, thumb: null, error: 'That image couldn’t be opened. Try a JPEG, PNG or WebP.' }
  }
  const blob = await scaled(bitmap, MAX_SIDE)
  const thumb = await scaled(bitmap, THUMB_SIDE)
  bitmap.close()
  if (!blob) return { blob: null, thumb: null, error: 'That image couldn’t be prepared.' }
  if (blob.size > MAX_IMAGE_BYTES) {
    return { blob: null, thumb: null, error: 'That image is too large, even scaled down.' }
  }
  return { blob, thumb, error: null }
}

async function scaled(bitmap: ImageBitmap, maxSide: number): Promise<Blob | null> {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))
  // Safari can't encode WebP and hands back a PNG instead; JPEG is far smaller then.
  const webp = await encode('image/webp')
  return webp && webp.type === 'image/webp' ? webp : encode('image/jpeg')
}

/** Saves a picture and returns its id, to go in the dream's `imagePath`. */
export async function saveDreamImage(blob: Blob, thumb: Blob | null) {
  const id = crypto.randomUUID()
  try {
    await put<StoredImage>(STORES.images, { id, blob, thumb })
    return { path: id, error: null }
  } catch (error) {
    return { path: null, error: storageError(error) }
  }
}

/** Best effort: a leftover picture only takes space, it's never shown without its dream. */
export async function removeDreamImages(ids: (string | null | undefined)[]) {
  const real = ids.filter((id): id is string => Boolean(id))
  for (const id of real) {
    for (const key of [linkKey(id, false), linkKey(id, true)]) {
      const url = links.get(key)
      if (url) URL.revokeObjectURL(url)
      links.delete(key)
    }
  }
  await remove(STORES.images, real).catch(() => undefined)
}

/** Forgets every picture link, after the stored data was replaced. */
export function forgetImageLinks() {
  for (const url of links.values()) URL.revokeObjectURL(url)
  links.clear()
}

// Page-local links to the stored pictures, shared by every component so each is made once.
const links = new Map<string, string>()
const linkKey = (id: string, thumb: boolean) => (thumb ? `thumb:${id}` : id)

async function link(id: string, thumb: boolean): Promise<string | null> {
  const key = linkKey(id, thumb)
  const known = links.get(key)
  if (known) return known
  const stored = await get<StoredImage>(STORES.images, id).catch(() => undefined)
  if (!stored) return null
  // Don't make a second link if another component got there while this one was reading.
  const raced = links.get(key)
  if (raced) return raced
  const url = URL.createObjectURL(thumb ? (stored.thumb ?? stored.blob) : stored.blob)
  links.set(key, url)
  return url
}

/**
 * Viewable links for the given pictures, by id; missing ones fill in once read from storage.
 * `reload` is kept for the image's onError, though a stored picture doesn't expire.
 */
export function useDreamImageUrls(
  ids: (string | null | undefined)[],
  { thumbnails = false } = {},
): { urls: Map<string, string>; reload: (id: string) => void } {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort()
  const wantedKey = wanted.join('|')
  const [, setVersion] = useState(0)

  useEffect(() => {
    const all = wantedKey ? wantedKey.split('|') : []
    const missing = all.filter((id) => !links.has(linkKey(id, thumbnails)))
    if (missing.length === 0) return
    let cancelled = false
    void Promise.all(missing.map((id) => link(id, thumbnails))).then(() => {
      if (!cancelled) setVersion((v) => v + 1)
    })
    return () => {
      cancelled = true
    }
  }, [wantedKey, thumbnails])

  const urls = new Map<string, string>()
  for (const id of wanted) {
    const url = links.get(linkKey(id, thumbnails))
    if (url) urls.set(id, url)
  }
  return { urls, reload: () => undefined }
}

export function useDreamImageUrl(id: string | null | undefined) {
  const { urls, reload } = useDreamImageUrls([id])
  return {
    url: id ? (urls.get(id) ?? null) : null,
    reload: () => {
      if (id) reload(id)
    },
  }
}

/** A prompt to paste into an image generator such as ChatGPT. */
export function dreamImagePrompt(dream: Pick<DreamInput, 'title' | 'body' | 'mood' | 'symbols'>): string {
  const lines = [
    'Create an illustration of this dream. Dreamlike, atmospheric and cinematic, soft light, rich colour, no text or lettering in the image. Square format.',
    '',
    `Title: ${dream.title.trim() || 'Untitled dream'}`,
  ]
  if (dream.mood) lines.push(`Mood: ${dream.mood}`)
  if (dream.symbols.length > 0) lines.push(`Key symbols: ${dream.symbols.join(', ')}`)
  lines.push('', 'The dream:', dream.body.trim() || '(no description yet)')
  return lines.join('\n')
}

// What changes when the site runs inside the Android app (Capacitor, see capacitor.config.ts)
// instead of a browser: no service worker or install prompt, Android's back button, the status
// bar icons, and files handed to the share sheet instead of downloaded.

import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'

/** True inside the Android app, false in a browser. */
export const isNativeApp = Capacitor.isNativePlatform()

/**
 * Android's back button goes back a page, and leaves the app from the first one. Without this
 * Capacitor closes the app on every press.
 */
export async function handleBackButton() {
  if (!isNativeApp) return
  const { App } = await import('@capacitor/app')
  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back()
    else void App.exitApp()
  })
}

/** Status bar icons that show on the theme's background: light on Dusk, dark on Dawn. */
export async function matchSystemBars(theme: 'dusk' | 'dawn') {
  if (!isNativeApp) return
  await SystemBars.setStyle({ style: theme === 'dawn' ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {})
}

// Files go through the plugin as base64; 3 MB pieces (a multiple of 3 bytes) encode on their
// own, so a large backup is written a piece at a time instead of as one huge string.
const PIECE = 3 * 1024 * 1024

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/** True when the person closed the share sheet without picking anything. */
export function isShareCancelled(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /cancel/i.test(message)
}

/**
 * Saves a file in the app's cache and opens Android's share sheet with it, so it can go to
 * Google Drive, email, a chat or Files. Rejects with a "cancel" message if the sheet is closed.
 */
export async function shareFile(filename: string, contents: Blob, title: string) {
  const { Directory, Filesystem } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const path = `share/${filename}`
  for (let start = 0; start === 0 || start < contents.size; start += PIECE) {
    const data = toBase64(new Uint8Array(await contents.slice(start, start + PIECE).arrayBuffer()))
    if (start === 0) {
      await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true })
    } else {
      await Filesystem.appendFile({ path, data, directory: Directory.Cache })
    }
  }
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache })
  await Share.share({ title, files: [uri], dialogTitle: title })
}

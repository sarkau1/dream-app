import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Set by the GitHub Pages deploy workflow to "/<repo-name>/"; defaults to "/" for local dev
  // and for hosts that serve from the domain root (e.g. Vercel/Netlify/a custom domain).
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [react(), tailwindcss()],
  // The list of built files, read by the service worker (public/sw.js) to keep the whole app on
  // the device for offline use. At the top level, not .vite/, so GitHub Pages serves it.
  build: { manifest: 'asset-manifest.json' },
})

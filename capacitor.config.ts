import type { CapacitorConfig } from '@capacitor/cli'

// The Android app (see README "Android app"): the built site in dist/ is packed inside the app,
// so it needs no server or domain. Build it with `npm run android:sync` and the GitHub workflow
// .github/workflows/android.yml.
const config: CapacitorConfig = {
  // The app's permanent id on Google Play. It can't change after the first upload.
  appId: 'io.github.sarkau1.duskanddawn',
  appName: 'Dusk & Dawn',
  webDir: 'dist',
  backgroundColor: '#05040f',
  plugins: {
    // Edge to edge, with env(safe-area-inset-*) set, as index.html asks (viewport-fit=cover).
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      // Light icons on Dusk's dark background; src/lib/native.ts switches them for Dawn.
      style: 'DARK',
    },
  },
}

export default config

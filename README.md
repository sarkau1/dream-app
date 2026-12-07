# Dusk & Dawn

A private dream journal and habit tracker that lives on your phone. There's no account and no
login: everything you write is kept on the device, in the browser's IndexedDB storage, and
nothing is sent anywhere. Tag the symbols you notice and the Dream Web shows how your dreams
connect.

## Stack

- React 19 + Vite + TypeScript + Tailwind CSS
- IndexedDB for storage (`src/lib/localDb.ts`), pictures included
- Deployed to GitHub Pages via GitHub Actions

## Local setup

1. `npm install`
2. `npm run dev`

No configuration is needed.

## Your data

Because everything is on the device, **Settings** (`/settings`) is where it's looked after:

- **Back up** saves everything (dreams, notes, pictures, habits, diary) to one JSON file. Keep it
  somewhere safe: clearing the browser's data or losing the phone loses whatever isn't backed up.
  Where the browser can, **Share…** sends it straight to a cloud drive, email or chat. The home
  page reminds you when the last backup is a week old (or after 3 days of writing with none);
  **Later** hides the reminder for 3 days (`src/lib/backupReminder.ts`).
- Backup files (`src/lib/backup.ts`) are one JSON document laid out one record per line
  (version 2), so they're written and read a line at a time instead of holding every picture in
  one string. Version 1 files can still be restored.
- **Restore a backup** replaces what's on the device with a backup file, on this phone or a new
  one. Each record is checked first (`src/lib/backupRecords.ts`): damaged or incomplete ones are
  left out and counted. What was on the device is kept as a safety copy
  (`src/lib/safetyCopy.ts`, its own IndexedDB database), so **Undo the last restore** can put it
  back.
- **Lock with a PIN** asks for a 4 to 8 digit PIN when the app opens and after a minute in the
  background (`src/lib/appLock.ts`, `src/components/AppLock.tsx`). Only a salted PBKDF2 hash is
  kept, and repeated wrong PINs make you wait. It hides the journal but doesn't encrypt it. A
  forgotten PIN can't be recovered: **Forgot your PIN?** erases the device's data.
- **Download your journal** as readable Markdown, and **Erase everything**.

The app asks the browser to keep its storage persistent so it isn't cleared when the device runs
low on space.

## Installing as an app

The site is a Progressive Web App: in Chrome or Edge (including on Android) it offers **Install
app**, and on iPhone use Share → Add to Home Screen. It then opens full screen from its own icon.
Data belongs to the browser it was written in, so install it in the browser you'll keep using.

- `public/manifest.webmanifest`: name, colours, icons and home-screen shortcuts.
- `public/sw.js`: the service worker. Pages load from the network first, so each deploy
  reaches users on their next open, and the last page is kept so the app opens without a
  connection too. It reads the build's `asset-manifest.json` (written by Vite, see
  `vite.config.ts`) and keeps every built file, so pages never opened before work offline.
  `public/offline.html` is only shown if the app was never fully loaded.
  Bump `VERSION` in it only when the worker's own logic changes.
- `public/icon.svg` is the source of the icons; the PNGs were rendered from it at 512, 192 and
  180 (Apple) pixels. Re-render them if it changes.

The service worker is only registered in production builds, so try installing on the deployed
site or with `npm run build && npm run preview`.

## Android app

The Android app (for Google Play) packs the built site inside the app with
[Capacitor](https://capacitorjs.com), so it needs no server or domain: everything, the journal
included, lives in the app's own private storage, and uninstalling deletes it.

- `capacitor.config.ts`: the app id (`io.github.sarkau1.duskanddawn`, permanent once on Play),
  name and system bars. `android/` is the generated Android project; `npm run android:sync`
  rebuilds the site and copies it in.
- `src/lib/native.ts`: what differs inside the app. No service worker or install prompt,
  Android's back button goes back a page, the status bar icons follow the theme, and files
  (backups, the Markdown journal) go to the share sheet, which includes saving to Files.
- `src/lib/nativeDictation.ts`: voice typing through the phone's own speech recognition, since
  the app's web view has no Web Speech API.
- Icons and splash come from `public/icon.svg`: `npm run android:assets` re-renders them.
- The app turns off Android's automatic cloud backup (`allowBackup="false"`), so nothing leaves
  the phone unless the person backs up themselves.

**Building**: [`.github/workflows/android.yml`](.github/workflows/android.yml) runs on every push
to `main` (or by hand from the Actions tab). Each run's **Artifacts** has a debug APK to install
on a phone for testing. With these repository secrets set (Settings → Secrets and variables →
Actions) it also builds the signed release, an `.aab` for Google Play and an `.apk`:
`ANDROID_KEYSTORE_BASE64` (the upload key file, base64), `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_PASSWORD` and `ANDROID_KEY_ALIAS`. The upload key itself is never in the repo; keep
it and its password backed up. With Play App Signing, a lost upload key can be reset through
Play support.

## Habits

`/habits` is a habit tracker. **Today** lists the day's habits to tick off, around a progress
ring; **Mirror** shows the honest numbers: this week's promises kept against last week's, done
and missed per habit, streaks, a Strong / Slipping / Neglected label from the last 30 days, and a
12-week grid where missed days show as gaps. The app keeps it honest (`src/lib/habitsApi.ts`):
only today and yesterday can be ticked or unticked, a habit can't be backdated, and stopping one
archives it so its history keeps counting (deleting one, which erases its history, takes a clear
warning). Tap a habit's emoji to edit, stop or delete it, and use Reorder to drag habits into
order.

## Dusk and Dawn

The menu has two halves of the day. **Dusk** (`/habits`) holds the habit tracker (Today and
Mirror) and the **Diary**; **Dawn** (`/journal`) is the Dream Journal.

## Diary

The Diary tab on Dusk (`/habits?tab=diary`; old `/thoughts` links redirect there) is a notebook
for waking life: thoughts, reading notes, ideas and reflections, kept apart from dreams so they
never show up in the journal or stats. It looks and works like the Dream Journal: a dated
timeline grouped by month, search, a filter by kind (Thought, Reading, Idea, Reflection), tags,
voice typing and autosaved drafts.

## Scripts

- `npm run dev` - start the dev server
- `npm run build` - typecheck and build for production
- `npm run lint` - run oxlint
- `npm test` - run the unit tests (Vitest; storage is tested against `fake-indexeddb`)

## Deployment

Pushing to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which
builds the app and publishes it to GitHub Pages. GitHub Pages itself needs to be enabled once
under Settings -> Pages -> Source -> GitHub Actions.

Every pull request runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (lint + test + build)
so changes get checked before merging.

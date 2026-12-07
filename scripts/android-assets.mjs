// Renders the Android app's source images into assets/ from public/icon.svg, for
// `npx capacitor-assets generate --android` (run both with `npm run android:assets`).
import sharp from 'sharp'

const svg = 'public/icon.svg'
const night = '#05040f'

// The full icon: the legacy launcher icon, and the adaptive icon's foreground (its disc sits
// inside Android's safe zone; the sky fills the rest).
await sharp(svg, { density: 1024 }).resize(1024, 1024).png().toFile('assets/icon-only.png')
await sharp(svg, { density: 1024 }).resize(1024, 1024).png().toFile('assets/icon-foreground.png')
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: night } }).png().toFile('assets/icon-background.png')

// Splash: the icon small and centred on the night sky.
const logo = await sharp(svg, { density: 600 }).resize(640, 640).png().toBuffer()
for (const name of ['splash.png', 'splash-dark.png']) {
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: night } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(`assets/${name}`)
}
console.log('assets/ rendered')

// Seeds sample data into a throwaway Chrome profile and takes Play Store screenshots.
// usage: node shots.mjs <outDir>
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OUT = process.argv[2]
const BASE = 'http://localhost:4173'
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const profile = mkdtempSync(join(tmpdir(), 'dd-shots-'))
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let wsUrl
for (let i = 0; i < 50 && !wsUrl; i++) {
  await sleep(200)
  try {
    const list = await (await fetch('http://127.0.0.1:9333/json')).json()
    wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl
  } catch {}
}
const ws = new WebSocket(wsUrl)
await new Promise((r) => (ws.onopen = r))
let id = 0
const pending = new Map()
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
}
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails))
  return r.result?.result?.value
}

await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 432, height: 864, deviceScaleFactor: 2.5, mobile: true })
await send('Emulation.setTouchEmulationEnabled', { enabled: true })

const go = async (path, wait = 1800) => { await send('Page.navigate', { url: BASE + path }); await sleep(wait) }
await go('/')

const seed = `(async () => {
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(7, 12); return d.toISOString() }
  const dreams = [
    [0, 'Flying over a glass city', 'I was gliding above a city made of glass. Every building glowed from inside, and I realised I was dreaming, so I flew higher until the stars were close enough to touch.', 'Lucid', ['flying', 'city', 'stars']],
    [1, 'The house with endless rooms', 'My grandmother\\'s house, but every door opened onto another room I had never seen. A cat kept leading me further in.', 'Recurring', ['house', 'cat', 'doors']],
    [3, 'Swimming with whales', 'Deep blue water, completely calm. Two whales swam beside me and I could breathe underwater without thinking about it.', 'Peaceful', ['ocean', 'whales', 'water']],
    [5, 'Late for a train that never came', 'Running through a station with a ticket in my hand, but the platform numbers kept changing.', 'Confusing', ['train', 'station', 'city']],
    [8, 'A forest of lanterns', 'Paper lanterns hanging from every tree. A cat sat on a branch and spoke in my brother\\'s voice.', 'Peaceful', ['forest', 'cat', 'stars']],
    [11, 'Back at school', 'An exam in a subject I never studied. The classroom slowly filled with water.', 'Nightmare', ['school', 'water', 'doors']],
    [15, 'Flying again', 'Same feeling as before: I noticed my hands looked strange and knew I was dreaming. I flew over the ocean.', 'Lucid', ['flying', 'ocean', 'hands']],
  ].map(([n, title, body, mood, symbols], i) => ({ id: 'd' + i, title, body, mood, symbols, dreamtOn: day(n), createdAt: iso(n), imagePath: null }))
  const habits = [
    ['Read 20 pages', '📚'], ['Morning walk', '🚶'], ['Write down dreams', '🌙'], ['No phone in bed', '📵'], ['Drink water', '💧'],
  ].map(([name, emoji], i) => ({ id: 'h' + i, name, emoji, days: [0,1,2,3,4,5,6], sortOrder: i, createdOn: day(60), archivedOn: null }))
  const checks = []
  habits.forEach((h, i) => { for (let n = 1; n < 60; n++) { if (n === 1 || (n * (i + 3)) % 7 !== 0 && !(i === 3 && n % 3 === 0)) checks.push({ key: h.id + '|' + day(n), habitId: h.id, day: day(n) }) } })
  checks.push({ key: 'h0|' + day(0), habitId: 'h0', day: day(0) }, { key: 'h2|' + day(0), habitId: 'h2', day: day(0) }, { key: 'h4|' + day(0), habitId: 'h4', day: day(0) })
  const thoughts = [
    ['On slowing down', 'Noticed today how much calmer the evening feels without the news on.', 'Reflection', ['evening', 'calm'], 0],
    ['The Overstory', 'The idea that trees talk to each other through roots stayed with me all day.', 'Reading', ['books', 'nature'], 2],
    ['Garden project', 'Herb boxes on the balcony: basil, mint, thyme.', 'Idea', ['home'], 4],
  ].map(([title, body, kind, tags, n], i) => ({ id: 't' + i, title, body, kind, tags, writtenOn: day(n), createdAt: iso(n) }))
  const db = await new Promise((res, rej) => { const r = indexedDB.open('dusk-and-dawn', 1); r.onupgradeneeded = () => { for (const [s, k] of [['dreams','id'],['notes','dreamId'],['thoughts','id'],['habits','id'],['habitChecks','key'],['blankNights','night'],['images','id']]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: k }) }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
  const tx = db.transaction(['dreams', 'habits', 'habitChecks', 'thoughts'], 'readwrite')
  dreams.forEach((d) => tx.objectStore('dreams').put(d))
  habits.forEach((d) => tx.objectStore('habits').put(d))
  checks.forEach((d) => tx.objectStore('habitChecks').put(d))
  thoughts.forEach((d) => tx.objectStore('thoughts').put(d))
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error) })
  db.close()
  localStorage.setItem('dreamapp:last-backup', String(Date.now()))
  return 'seeded'
})()`
console.log(await evaluate(seed))

const shots = [
  ['01-home', '/'],
  ['02-journal', '/journal'],
  ['03-dream', '/dreams/d0'],
  ['04-dream-web', '/web', 4500],
  ['05-habits-today', '/habits'],
  ['06-habits-mirror', '/habits?tab=mirror'],
  ['07-diary', '/habits?tab=diary'],
  ['08-progress', '/progress'],
]
for (const [name, path, wait] of shots) {
  await go(path, wait ?? 2000)
  const r = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'))
  console.log('saved', name)
}
ws.close()
chrome.kill()

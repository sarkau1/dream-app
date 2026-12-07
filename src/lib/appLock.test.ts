import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attemptUnlock,
  checkPin,
  FIRST_WAIT_MS,
  FREE_ATTEMPTS,
  hasPin,
  removePin,
  setPin,
  waitAfterFailures,
  waitBeforeAttempt,
} from './appLock'

// Vitest runs in Node, which has no localStorage: a small in-memory one is enough.
const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => void store.set(key, String(value)),
  removeItem: (key) => void store.delete(key),
  clear: () => store.clear(),
  key: (i) => [...store.keys()][i] ?? null,
  get length() {
    return store.size
  },
}

// The wait is also kept on the monotonic clock; tests move it along with `now`.
let mono = 0
vi.spyOn(performance, 'now').mockImplementation(() => mono)

beforeEach(() => {
  store.clear()
  removePin()
  mono = 0
})

describe('app lock', () => {
  it('sets, checks and removes a PIN without storing it', async () => {
    expect(hasPin()).toBe(false)
    expect(await checkPin('anything')).toBe(true)

    await setPin('2468')
    expect(hasPin()).toBe(true)
    expect([...store.values()].join()).not.toContain('2468')
    expect(await checkPin('2468')).toBe(true)
    expect(await checkPin('1357')).toBe(false)

    removePin()
    expect(hasPin()).toBe(false)
  })

  it('only accepts 4 to 8 digits', async () => {
    await expect(setPin('123')).rejects.toThrow()
    await expect(setPin('123456789')).rejects.toThrow()
    await expect(setPin('12ab')).rejects.toThrow()
  })

  it('makes guessing slow after a few wrong PINs', async () => {
    await setPin('2468')
    const now = 1_000_000
    for (let i = 1; i < FREE_ATTEMPTS; i++) expect(await attemptUnlock('0000', now)).toEqual({ ok: false, waitMs: 0 })
    expect(await attemptUnlock('0000', now)).toEqual({ ok: false, waitMs: FIRST_WAIT_MS })
    // Even the right PIN waits.
    mono = 1000
    expect((await attemptUnlock('2468', now + 1000)).ok).toBe(false)
    expect(waitBeforeAttempt(now + 1000)).toBe(FIRST_WAIT_MS - 1000)
    mono = FIRST_WAIT_MS
    expect((await attemptUnlock('2468', now + FIRST_WAIT_MS)).ok).toBe(true)
    expect(waitBeforeAttempt(now + FIRST_WAIT_MS)).toBe(0)
  })

  it('isn’t skipped by moving the device clock forward', async () => {
    await setPin('2468')
    const now = 1_000_000
    for (let i = 0; i < FREE_ATTEMPTS; i++) await attemptUnlock('0000', now)
    mono = 1000
    const clockMoved = now + 10 * FIRST_WAIT_MS
    expect(waitBeforeAttempt(clockMoved)).toBe(FIRST_WAIT_MS - 1000)
    expect((await attemptUnlock('2468', clockMoved)).ok).toBe(false)
  })

  it('counts a try before checking it, so guesses at the same time all count', async () => {
    await setPin('2468')
    const now = 1_000_000
    for (let i = 1; i < FREE_ATTEMPTS; i++) await attemptUnlock('0000', now)
    // Two lock screens (tabs) guessing at once: the second must already have to wait.
    const [first, second] = await Promise.all([attemptUnlock('0000', now), attemptUnlock('1111', now)])
    expect(first).toEqual({ ok: false, waitMs: FIRST_WAIT_MS })
    expect(second.ok).toBe(false)
    expect(second.waitMs).toBe(FIRST_WAIT_MS)
    expect(JSON.parse(store.get('dreamapp:pin-failures')!).count).toBe(FREE_ATTEMPTS)
  })

  it('doubles the wait after each further miss', () => {
    expect(waitAfterFailures(FREE_ATTEMPTS - 1)).toBe(0)
    expect(waitAfterFailures(FREE_ATTEMPTS)).toBe(FIRST_WAIT_MS)
    expect(waitAfterFailures(FREE_ATTEMPTS + 2)).toBe(FIRST_WAIT_MS * 4)
  })
})

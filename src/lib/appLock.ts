// The optional PIN that locks the app when it's opened and after a while in the background.
//
// It keeps the journal from a glance when the phone is handed to someone; it doesn't encrypt the
// data, which stays readable to anyone who can get into the browser's storage. Only a salted,
// slow hash of the PIN is kept (PBKDF2), in localStorage. A forgotten PIN can't be recovered: the
// way out is erasing the device's data (see LockScreen).

const PIN_KEY = 'dreamapp:pin'
const FAILURES_KEY = 'dreamapp:pin-failures'
const ITERATIONS = 150_000

/** 4 to 8 digits. */
export const PIN_PATTERN = /^\d{4,8}$/
/** How long the app can be in the background before it asks for the PIN again. */
export const RELOCK_AFTER_MS = 60_000
/** Wrong PINs allowed before a wait, and the first wait (it doubles after each further miss). */
export const FREE_ATTEMPTS = 5
export const FIRST_WAIT_MS = 30_000

interface StoredPin {
  salt: string
  hash: string
  iterations: number
}

interface Failures {
  count: number
  /** No attempts are accepted before this time. */
  until: number
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return toBase64(new Uint8Array(bits))
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function storedPin(): StoredPin | null {
  const pin = readJson<StoredPin>(PIN_KEY)
  return pin && typeof pin.salt === 'string' && typeof pin.hash === 'string' && pin.iterations > 0 ? pin : null
}

export function hasPin(): boolean {
  return storedPin() !== null
}

/** Sets or replaces the PIN. Throws if it can't be saved (storage blocked). */
export async function setPin(pin: string): Promise<void> {
  if (!PIN_PATTERN.test(pin)) throw new Error('Use 4 to 8 digits.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const record: StoredPin = { salt: toBase64(salt), hash: await derive(pin, salt, ITERATIONS), iterations: ITERATIONS }
  localStorage.setItem(PIN_KEY, JSON.stringify(record))
  clearFailures()
}

export function removePin() {
  try {
    localStorage.removeItem(PIN_KEY)
  } catch {
    // Nothing was saved, so there's nothing to remove.
  }
  clearFailures()
}

/** Whether `pin` is the PIN (true when none is set). */
export async function checkPin(pin: string): Promise<boolean> {
  const stored = storedPin()
  if (!stored) return true
  return (await derive(pin, fromBase64(stored.salt), stored.iterations)) === stored.hash
}

function failures(): Failures {
  return readJson<Failures>(FAILURES_KEY) ?? { count: 0, until: 0 }
}

/**
 * The current wait measured on the monotonic clock (performance.now), which moving the device's
 * clock doesn't change. It lasts as long as this page; across reloads the stored wait applies.
 */
let sessionUntil = 0

function clearFailures() {
  sessionUntil = 0
  try {
    localStorage.removeItem(FAILURES_KEY)
  } catch {
    // Storage blocked.
  }
}

/** Milliseconds until another attempt is accepted (0 = now). */
export function waitBeforeAttempt(now = Date.now()): number {
  return Math.max(0, failures().until - now, sessionUntil - performance.now())
}

/** Counts one more wrong PIN (re-reading the count so other tabs' misses are kept). */
function recordFailure(now: number): number {
  const count = failures().count + 1
  const waitMs = waitAfterFailures(count)
  sessionUntil = performance.now() + waitMs
  try {
    localStorage.setItem(FAILURES_KEY, JSON.stringify({ count, until: now + waitMs } satisfies Failures))
  } catch {
    // Storage blocked: no slowdown across reloads, but the PIN still isn't accepted.
  }
  return waitMs
}

/** The wait after the `count`th wrong PIN in a row. */
export function waitAfterFailures(count: number): number {
  return count < FREE_ATTEMPTS ? 0 : FIRST_WAIT_MS * 2 ** (count - FREE_ATTEMPTS)
}

/**
 * Tries a PIN, counting wrong ones so guessing gets slow. Kept across reloads, so closing the
 * app doesn't reset the wait. The attempt is counted as a miss before the (slow) check runs, and
 * cleared only if the PIN is right, so lock screens in several tabs can't each slip a guess in
 * during the check.
 */
export async function attemptUnlock(pin: string, now = Date.now()): Promise<{ ok: boolean; waitMs: number }> {
  const wait = waitBeforeAttempt(now)
  if (wait > 0) return { ok: false, waitMs: wait }
  const waitMs = recordFailure(now)
  if (await checkPin(pin)) {
    clearFailures()
    return { ok: true, waitMs: 0 }
  }
  return { ok: false, waitMs }
}

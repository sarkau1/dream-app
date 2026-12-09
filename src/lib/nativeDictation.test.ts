import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A stand-in for the plugin that behaves like its Android code: start() resolves with nothing
// once listening begins, stop() never resolves, and results arrive as 'partialResults' events.
const plugin = vi.hoisted(() => {
  const listeners = new Map<string, (data: unknown) => void>()
  const state = { listening: false, available: true, permission: 'granted' }
  return {
    listeners,
    state,
    api: {
      available: vi.fn(async () => ({ available: state.available })),
      checkPermissions: vi.fn(async () => ({ speechRecognition: state.permission })),
      requestPermissions: vi.fn(async () => ({ speechRecognition: state.permission })),
      addListener: vi.fn(async (event: string, fn: (data: unknown) => void) => {
        listeners.set(event, fn)
        return { remove: async () => void listeners.delete(event) }
      }),
      start: vi.fn(async () => {
        state.listening = true
        return undefined
      }),
      stop: vi.fn(() => {
        state.listening = false
        return new Promise<void>(() => {})
      }),
      isListening: vi.fn(async () => ({ listening: state.listening })),
    },
  }
})

vi.mock('@capacitor-community/speech-recognition', () => ({ SpeechRecognition: plugin.api }))

import { NativeRecognition } from './nativeDictation'

const state = plugin.state

function session() {
  const recognition = new NativeRecognition()
  const texts: string[] = []
  const errors: string[] = []
  let ended = 0
  recognition.onresult = (event) => texts.push(event.results[0][0].transcript)
  recognition.onerror = (event) => errors.push(event.error)
  recognition.onend = () => void ended++
  return { recognition, texts, errors, ended: () => ended }
}

const say = (text: string) => plugin.listeners.get('partialResults')?.({ matches: [text] })

beforeEach(() => {
  vi.useFakeTimers()
  plugin.api.start.mockClear()
  plugin.api.start.mockImplementation(async () => {
    state.listening = true
    return undefined
  })
  plugin.listeners.clear()
  Object.assign(plugin.state, { listening: false, available: true, permission: 'granted' })
})
afterEach(() => vi.useRealTimers())

describe('NativeRecognition', () => {
  it('starts even though the plugin resolves start() with nothing', async () => {
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(plugin.api.start).toHaveBeenCalled()
    expect(s.errors).toEqual([])
    expect(s.ended()).toBe(0)
  })

  it('delivers each update as the whole text so far, and keeps the last words after Stop', async () => {
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(0)
    say('i was')
    say('I was flying')
    s.recognition.stop()
    say('I was flying over the sea')
    await vi.advanceTimersByTimeAsync(2000)
    expect(s.texts).toEqual(['i was', 'I was flying', 'I was flying over the sea'])
    expect(s.errors).toEqual([])
    expect(s.ended()).toBe(1)
  })

  it('keeps listening through a pause, adding the next stretch after the first', async () => {
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(2000)
    say('I was flying')
    state.listening = false // Android stops at the pause
    await vi.advanceTimersByTimeAsync(500)
    say('I was flying over the sea') // the stretch's final result
    await vi.advanceTimersByTimeAsync(0)
    expect(plugin.api.start).toHaveBeenCalledTimes(2)
    expect(s.ended()).toBe(0)
    await vi.advanceTimersByTimeAsync(1000)
    say('then I landed')
    expect(s.texts.at(-1)).toBe('I was flying over the sea then I landed')
    s.recognition.stop()
    await vi.advanceTimersByTimeAsync(2000)
    expect(s.ended()).toBe(1)
    expect(s.errors).toEqual([])
  })

  it('restarts after a stretch ends even when no final result comes', async () => {
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(2000)
    say('hello')
    state.listening = false
    await vi.advanceTimersByTimeAsync(2000)
    expect(plugin.api.start).toHaveBeenCalledTimes(2)
    expect(s.ended()).toBe(0)
    s.recognition.abort()
  })

  it('ends after a long silence, keeping what was said', async () => {
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(2000)
    say('hello')
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(5000)
      state.listening = false // Android gives up on each silent stretch
      await vi.advanceTimersByTimeAsync(1500)
    }
    expect(s.ended()).toBe(1)
    expect(s.errors).toEqual([])
    expect(s.texts.at(-1)).toBe('hello')
  })

  it('says nothing was heard after a long silence', async () => {
    const s = session()
    s.recognition.start()
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(5000)
      state.listening = false
      await vi.advanceTimersByTimeAsync(1500)
    }
    expect(s.errors).toEqual(['no-speech'])
    expect(s.ended()).toBe(1)
  })

  it('gives up with an error when the recognizer keeps failing at once', async () => {
    plugin.api.start.mockImplementation(async () => {
      state.listening = true
      setTimeout(() => (state.listening = false), 100) // e.g. offline: ends straight away
      return undefined
    })
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(s.errors).toEqual(['unknown'])
    expect(s.ended()).toBe(1)
  })

  it('drops later words after abort', async () => {
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(0)
    say('keep')
    s.recognition.abort()
    say('keep this too')
    await vi.advanceTimersByTimeAsync(3000)
    expect(s.texts).toEqual(['keep'])
    expect(s.ended()).toBe(1)
  })

  it('reports a refused microphone once', async () => {
    plugin.state.permission = 'denied'
    const s = session()
    s.recognition.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.errors).toEqual(['not-allowed'])
    expect(s.ended()).toBe(1)
  })
})

// Voice typing in the Android app. The app's web view has no Web Speech API, so this asks the
// phone's own speech recognition (usually Google's) through a Capacitor plugin, and looks like
// the browser's Recognition to DictationButton.
//
// Android's recognizer hears one stretch of speech and stops at the first pause; it has no
// continuous mode. So that a pause to think doesn't end voice typing, each stretch that ends is
// kept and listening starts again, until the person taps Stop or says nothing for a while.
//
// How the plugin (@capacitor-community/speech-recognition 8, Android) behaves with partial
// results on, which shapes this:
// - start() resolves at once, with nothing, as soon as listening begins.
// - Every update of a stretch, the final one included, arrives as a 'partialResults' event
//   holding the whole stretch so far (Android may revise earlier words). Each is delivered as
//   the session's full text (finished stretches plus this one): DictationButton's form replaces
//   the session's text rather than adding.
// - Errors after start() (no speech, network, busy) are never reported, and stop() never
//   resolves. So isListening() is polled, and once a stretch ends a moment is left for its last
//   words before listening starts again.

import type { PluginListenerHandle } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import type { Recognition, RecognitionResultEvent } from './dictation'

const POLL_MS = 400
// After Android stops listening, a stretch's final words can take a moment to arrive.
const LAST_WORDS_MS = 1200
// Nothing heard for this long ends voice typing, as browsers do.
const SILENCE_LIMIT_MS = 20_000
// A stretch ending this soon with nothing heard means the recognizer failed (offline, busy);
// this many in a row ends voice typing with an error instead of retrying forever.
const QUICK_END_MS = 600
const QUICK_ENDS_LIMIT = 4
// A 'stopped' event this soon after listening (re)starts is left over from the stretch before.
const STALE_EVENT_MS = 300

function fullText(text: string): RecognitionResultEvent {
  return { resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] }
}

function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/permission/i.test(message)) return 'not-allowed'
  if (/no match|no speech|didn.t understand|timeout/i.test(message)) return 'no-speech'
  if (/network|server/i.test(message)) return 'network'
  if (/language/i.test(message)) return 'language-not-supported'
  return 'unknown'
}

export class NativeRecognition implements Recognition {
  lang = 'en-US'
  continuous = false
  interimResults = true
  onresult: ((event: RecognitionResultEvent) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null

  /** Stretches already finished in this session. */
  private stretches: string[] = []
  /** The stretch being heard now. */
  private current = ''
  // A stretch is starting (start() not yet resolved), or has ended and awaits its last words.
  private starting = false
  private stretchEnded = false
  private stretchStartedAt = 0
  private stretchEndedAt = 0
  // Bumped at each (re)start, so a poll answer about an earlier stretch is ignored.
  private generation = 0
  private lastHeardAt = 0
  private quickEnds = 0
  private stoppedByUser = false
  private errorReported = false
  private finished = false
  private handles: PluginListenerHandle[] = []
  private poll: ReturnType<typeof setInterval> | undefined
  private lastWords: ReturnType<typeof setTimeout> | undefined

  start() {
    void this.listen()
  }

  /** Stop listening, keeping what was said (the last words can still arrive). */
  stop() {
    if (this.finished) return
    this.stoppedByUser = true
    void SpeechRecognition.stop().catch(() => {})
    if (this.starting) this.finish()
    else this.endStretch()
  }

  /** Stop at once and drop anything still to come. */
  abort() {
    this.stoppedByUser = true
    void SpeechRecognition.stop().catch(() => {})
    this.finish()
  }

  private text() {
    return [...this.stretches, this.current].filter(Boolean).join(' ')
  }

  private async listen() {
    try {
      const { available } = await SpeechRecognition.available()
      if (!available) return this.fail('not-available')
      let permission = await SpeechRecognition.checkPermissions()
      if (permission.speechRecognition !== 'granted') permission = await SpeechRecognition.requestPermissions()
      if (permission.speechRecognition !== 'granted') return this.fail('not-allowed')
      if (this.finished) return
      this.handles.push(
        await SpeechRecognition.addListener('partialResults', ({ matches }) => {
          const text = matches?.[0]?.trim() ?? ''
          if (!text || this.finished || this.starting) return
          this.current = text
          this.lastHeardAt = Date.now()
          this.onresult?.(fullText(this.text()))
          // After the stretch ended, this is its final result: no need to wait any longer.
          if (this.stretchEnded) this.nextStretch()
        }),
        await SpeechRecognition.addListener('listeningState', ({ status }) => {
          if (status === 'stopped' && Date.now() - this.stretchStartedAt >= STALE_EVENT_MS) this.endStretch()
        }),
      )
      if (this.finished) return
      this.lastHeardAt = Date.now()
      await this.startStretch()
      this.poll = setInterval(() => {
        const generation = this.generation
        SpeechRecognition.isListening()
          .then(({ listening }) => {
            if (!listening && generation === this.generation) this.endStretch()
          })
          .catch(() => {
            if (generation === this.generation) this.endStretch()
          })
      }, POLL_MS)
    } catch (error) {
      this.fail(errorCode(error))
    }
  }

  private async startStretch() {
    this.starting = true
    this.current = ''
    this.generation++
    await SpeechRecognition.start({ language: this.lang, maxResults: 1, partialResults: true, popup: false })
    this.starting = false
    this.stretchEnded = false
    this.stretchStartedAt = Date.now()
  }

  private endStretch() {
    if (this.stretchEnded || this.starting || this.finished) return
    this.stretchEnded = true
    this.stretchEndedAt = Date.now()
    this.lastWords = setTimeout(() => this.nextStretch(), LAST_WORDS_MS)
  }

  /** Keep the stretch that ended, then listen again unless it's time to stop. */
  private nextStretch() {
    clearTimeout(this.lastWords)
    if (this.finished || this.starting || !this.stretchEnded) return
    const heardNothing = !this.current
    if (this.current) this.stretches.push(this.current)
    this.current = ''
    if (this.stoppedByUser || Date.now() - this.lastHeardAt > SILENCE_LIMIT_MS) return this.finish()
    const quick = heardNothing && this.stretchEndedAt - this.stretchStartedAt < QUICK_END_MS
    this.quickEnds = quick ? this.quickEnds + 1 : 0
    if (this.quickEnds >= QUICK_ENDS_LIMIT) return this.fail('unknown')
    this.startStretch().catch((error) => this.fail(errorCode(error)))
  }

  private fail(code: string) {
    if (this.finished) return
    this.errorReported = true
    this.onerror?.({ error: code })
    this.finish()
  }

  private finish() {
    if (this.finished) return
    this.finished = true
    clearInterval(this.poll)
    clearTimeout(this.lastWords)
    for (const handle of this.handles) void handle.remove()
    this.handles = []
    if (!this.stoppedByUser) void SpeechRecognition.stop().catch(() => {})
    // Ended on its own without hearing anything: say so, as the browser does.
    if (!this.text() && !this.stoppedByUser && !this.errorReported) this.onerror?.({ error: 'no-speech' })
    this.onend?.()
  }
}

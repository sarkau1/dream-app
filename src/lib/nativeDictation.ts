// Voice typing in the Android app. The app's web view has no Web Speech API, so this asks the
// phone's own speech recognition (usually Google's) through a Capacitor plugin, and looks like
// the browser's Recognition to DictationButton.
//
// Android listens to one stretch of speech and stops after a pause, as browsers do. Words still
// being recognised arrive as interim results; the stretch is delivered as one finished result
// when listening stops (Android sometimes revises earlier words, which would repeat them if each
// update were added as it came).

import type { PluginListenerHandle } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import type { Recognition, RecognitionResultEvent } from './dictation'

function results(text: string, isFinal: boolean): RecognitionResultEvent {
  return { resultIndex: 0, results: [{ isFinal, 0: { transcript: text } }] }
}

function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/permission/i.test(message)) return 'not-allowed'
  if (/no match|no speech|didn.t understand|timeout/i.test(message)) return 'no-speech'
  if (/network/i.test(message)) return 'network'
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

  private latest = ''
  private finished = false
  private handles: PluginListenerHandle[] = []

  start() {
    void this.listen()
  }

  stop() {
    void SpeechRecognition.stop()
      .catch(() => {})
      .then(() => this.finish())
  }

  abort() {
    this.latest = ''
    this.stop()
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
          const text = matches?.[0] ?? ''
          if (!text || this.finished) return
          this.latest = text
          this.onresult?.(results(text, false))
        }),
        await SpeechRecognition.addListener('listeningState', ({ status }) => {
          if (status === 'stopped') this.finish()
        }),
      )
      const { matches } = await SpeechRecognition.start({
        language: this.lang,
        maxResults: 1,
        partialResults: true,
        popup: false,
      })
      if (matches?.[0]) this.latest = matches[0]
    } catch (error) {
      this.fail(errorCode(error))
    }
  }

  private fail(code: string) {
    if (!this.finished) this.onerror?.({ error: code })
    this.finish()
  }

  private finish() {
    if (this.finished) return
    this.finished = true
    if (this.latest) this.onresult?.(results(this.latest, true))
    for (const handle of this.handles) void handle.remove()
    this.handles = []
    this.onend?.()
  }
}

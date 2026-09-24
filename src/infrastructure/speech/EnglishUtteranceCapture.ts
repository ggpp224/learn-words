import {
  MicPcmCapture,
  floatToBase64Pcm16,
  rmsLevel,
} from './MicPcmCapture'
import type { SpeechRecognizerStatus } from './LocalKwsRecognizerAdapter'

/**
 * Continuous SenseVoice capture for English shadowing.
 * Preserves spaces; does not parse Chinese voice commands.
 */
export class EnglishUtteranceCapture {
  private _status: SpeechRecognizerStatus = 'idle'
  private capture: MicPcmCapture | null = null
  private unsubTranscript: (() => void) | null = null
  private unsubStatus: (() => void) | null = null
  private muted = true

  constructor(
    private readonly onUtterance: (
      text: string,
      meta: { isFinal: boolean },
    ) => void,
    private readonly onStatusChange?: (status: SpeechRecognizerStatus) => void,
  ) {}

  get status(): SpeechRecognizerStatus {
    return this._status
  }

  private setStatus(status: SpeechRecognizerStatus): void {
    this._status = status
    this.onStatusChange?.(status)
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    void window.learnWords.setSpeechMuted(muted)
    void window.learnWords.resetSpeechStream()
  }

  async start(): Promise<void> {
    this.stop()

    this.unsubTranscript = window.learnWords.onSpeechTranscript((payload) => {
      if (this.muted) {
        return
      }
      const text = String(payload.text ?? '')
        .replace(/\s+/g, ' ')
        .trim()
      if (!text || text === '…' || text === '...') {
        return
      }
      this.onUtterance(text, { isFinal: payload.final })
    })

    this.unsubStatus = window.learnWords.onSpeechStatus((payload) => {
      if (
        payload.status === 'listening' ||
        payload.status === 'idle' ||
        payload.status === 'unsupported' ||
        payload.status === 'error'
      ) {
        this.setStatus(payload.status)
      }
    })

    const started = await window.learnWords.startLocalSpeech()
    if (!started.ok) {
      this.setStatus(
        started.message?.includes('模型') ? 'unsupported' : 'error',
      )
      return
    }

    this.setMuted(true)

    this.capture = new MicPcmCapture((sampleRate, samples) => {
      if (this.muted) {
        return
      }
      void rmsLevel(samples)
      const pcmBase64 = floatToBase64Pcm16(samples)
      window.learnWords.sendAudioChunk(sampleRate, pcmBase64)
    })

    const mic = await this.capture.start()
    if (mic === 'denied') {
      this.capture.stop()
      this.capture = null
      await window.learnWords.stopLocalSpeech()
      this.setStatus('denied')
      return
    }
    if (mic === 'unavailable') {
      this.capture.stop()
      this.capture = null
      await window.learnWords.stopLocalSpeech()
      this.setStatus('error')
      return
    }

    this.setStatus('listening')
  }

  stop(): void {
    this.muted = true
    this.capture?.stop()
    this.capture = null
    this.unsubTranscript?.()
    this.unsubTranscript = null
    this.unsubStatus?.()
    this.unsubStatus = null
    void window.learnWords.stopLocalSpeech()
    this.setStatus('idle')
  }
}

import {
  MicPcmCapture,
  floatToBase64Pcm16,
  rmsLevel,
} from './MicPcmCapture'
import { VoiceCommandParser } from '@/domain/VoiceCommandParser'

export type SpeechRecognizerStatus =
  | 'idle'
  | 'listening'
  | 'unsupported'
  | 'denied'
  | 'error'

export interface SpeechRecognizer {
  start(): Promise<void>
  stop(): void
  setMuted(muted: boolean): void
  readonly status: SpeechRecognizerStatus
}

/** @deprecated kept for tests — ASR path uses VoiceCommandParser directly. */
export function normalizeKwsKeyword(keyword: string): string {
  const text = keyword.replace(/\s+/g, '').trim()
  return VoiceCommandParser.parse(text) ? text : ''
}

/**
 * Continuous local ASR via VAD + SenseVoice (utterance finals).
 * Every finalized transcript is forwarded for UI debug / commands.
 */
export class LocalKwsRecognizerAdapter implements SpeechRecognizer {
  private _status: SpeechRecognizerStatus = 'idle'
  private capture: MicPcmCapture | null = null
  private unsubTranscript: (() => void) | null = null
  private unsubStatus: (() => void) | null = null
  private unsubAudioStats: (() => void) | null = null
  private muted = true
  private chunksSent = 0
  private chunksAcked = 0
  private latestMicLevel = 0

  constructor(
    private readonly onTranscript: (
      text: string,
      meta: { isFinal: boolean; isCommand: boolean; raw: string },
    ) => void,
    private readonly onStatusChange?: (status: SpeechRecognizerStatus) => void,
    private readonly onAudioDebug?: (info: {
      micLevel: number
      muted: boolean
      chunksSent: number
      chunksAcked: number
    }) => void,
  ) {}

  get status(): SpeechRecognizerStatus {
    return this._status
  }

  private setStatus(status: SpeechRecognizerStatus): void {
    this._status = status
    this.onStatusChange?.(status)
  }

  private emitAudioDebug(): void {
    this.onAudioDebug?.({
      micLevel: this.latestMicLevel,
      muted: this.muted,
      chunksSent: this.chunksSent,
      chunksAcked: this.chunksAcked,
    })
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    void window.learnWords.setSpeechMuted(muted)
    void window.learnWords.resetSpeechStream()
    this.emitAudioDebug()
  }

  async start(): Promise<void> {
    this.stop()
    this.chunksSent = 0
    this.chunksAcked = 0

    this.unsubTranscript = window.learnWords.onSpeechTranscript((payload) => {
      if (this.muted) {
        return
      }
      const raw = (payload.text || '').replace(/\s+/g, '').trim()
      if (!raw || raw === '…' || raw === '...') {
        if (raw === '…' || raw === '...') {
          this.onTranscript('…', {
            isFinal: false,
            isCommand: false,
            raw: '…',
          })
        }
        return
      }
      const command = VoiceCommandParser.parse(raw)
      const isCommand = command !== null
      this.onTranscript(raw, {
        isFinal: payload.final,
        isCommand,
        raw,
      })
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

    this.unsubAudioStats = window.learnWords.onSpeechAudioStats((payload) => {
      this.chunksAcked = payload.chunks
      this.emitAudioDebug()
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
      this.latestMicLevel = rmsLevel(samples)
      this.emitAudioDebug()

      if (this.muted) {
        return
      }
      // Always feed continuous PCM (including quiet frames). Dropping
      // low-RMS chunks breaks syllable continuity and triggers early
      // endpoint on the first character of multi-char commands.
      const pcmBase64 = floatToBase64Pcm16(samples)
      window.learnWords.sendAudioChunk(sampleRate, pcmBase64)
      this.chunksSent += 1
      this.emitAudioDebug()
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

    this.setStatus('idle')
    this.emitAudioDebug()
  }

  stop(): void {
    this.muted = true
    this.capture?.stop()
    this.capture = null
    this.unsubTranscript?.()
    this.unsubTranscript = null
    this.unsubStatus?.()
    this.unsubStatus = null
    this.unsubAudioStats?.()
    this.unsubAudioStats = null
    void window.learnWords.stopLocalSpeech()
    this.setStatus('idle')
  }
}

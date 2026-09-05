import {
  DEFAULT_SPEAK_CONTENT_SCOPE,
  normalizeSpeakContentScope,
  type SpeakContentScope,
} from './SpeakContentScope'

export interface TtsVoicePrefs {
  /** SpeechSynthesis pitch: typically 0.5–2, default 1. */
  pitch: number
  /**
   * Rate multiplier on top of language defaults.
   * 1 = normal; 0.5 slower; 1.5 faster. Clamped 0.5–1.8.
   */
  rate: number
  /** Preferred system voice URI when available. */
  voiceURI: string | null
  /** Fallback match by display name. */
  voiceName: string | null
  /** Which bilingual content to speak during dictation. */
  speakScope: SpeakContentScope
}

export const DEFAULT_TTS_PREFS: TtsVoicePrefs = {
  pitch: 1,
  rate: 1,
  voiceURI: null,
  voiceName: null,
  speakScope: DEFAULT_SPEAK_CONTENT_SCOPE,
}

export function clampPitch(pitch: number): number {
  if (!Number.isFinite(pitch)) {
    return 1
  }
  return Math.min(2, Math.max(0.5, pitch))
}

export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) {
    return 1
  }
  return Math.min(1.8, Math.max(0.5, rate))
}

/** Apply user rate multiplier onto a language base rate. */
export function effectiveSpeechRate(baseRate: number, multiplier: number): number {
  const scaled = baseRate * clampRate(multiplier)
  return Math.min(2, Math.max(0.1, Number(scaled.toFixed(3))))
}

export function normalizeTtsPrefs(
  input: Partial<TtsVoicePrefs> | null | undefined,
): TtsVoicePrefs {
  return {
    pitch: clampPitch(input?.pitch ?? DEFAULT_TTS_PREFS.pitch),
    rate: clampRate(input?.rate ?? DEFAULT_TTS_PREFS.rate),
    voiceURI:
      typeof input?.voiceURI === 'string' && input.voiceURI.trim()
        ? input.voiceURI
        : null,
    voiceName:
      typeof input?.voiceName === 'string' && input.voiceName.trim()
        ? input.voiceName
        : null,
    speakScope: normalizeSpeakContentScope(
      input?.speakScope ?? DEFAULT_TTS_PREFS.speakScope,
    ),
  }
}

/**
 * English dictation may speak bilingual content. Chinese segments always use
 * Ting-Ting (婷婷) with neutral pitch/rate so English voice tweaks do not
 * distort Mandarin pacing.
 */
export function prefsForDictationUtterance(
  subject: 'en' | 'zh',
  lang: string,
  prefs: TtsVoicePrefs,
): TtsVoicePrefs {
  if (subject === 'en' && /^zh\b/i.test(lang)) {
    return {
      ...prefs,
      pitch: 1,
      rate: 1,
      voiceURI: null,
      voiceName: 'Ting-Ting',
    }
  }
  return prefs
}

export type { SpeakContentScope }

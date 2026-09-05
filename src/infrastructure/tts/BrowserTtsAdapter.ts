import {
  clampPitch,
  effectiveSpeechRate,
  type TtsVoicePrefs,
} from '@/domain/TtsVoicePrefs'

export interface TextToSpeech {
  speak(
    text: string,
    lang?: string,
    options?: SpeakOptions,
  ): Promise<void>
  cancel(): void
  listVoices(lang?: string): Promise<SpeechSynthesisVoice[]>
}

export interface SpeakOptions {
  keepPunctuation?: boolean
  prefs?: Partial<TtsVoicePrefs> | null
  /** Absolute rate override; when omitted Chinese uses length-based rate. */
  rate?: number
  /**
   * When false, do not cancel the synthesis queue first.
   * Used to chain bilingual utterances without a harsh cut.
   */
  cancelPrevious?: boolean
}

/** Pure helpers — exported for unit tests. */
export function isMandarinMainlandVoice(voice: {
  lang: string
  name: string
}): boolean {
  const lang = voice.lang.toLowerCase()
  const name = voice.name.toLowerCase()
  if (
    /zh-hk|zh-yue|yue|cantonese|sin[- ]?ji|粤|廣東|广东/i.test(lang) ||
    /zh-hk|zh-yue|yue|cantonese|sin[- ]?ji|粤|廣東|广东/i.test(name)
  ) {
    return false
  }
  return (
    /zh-cn|cmn-hans|cmn_cn/i.test(lang) ||
    /ting[- ]?ting|婷婷|yao[- ]?yao|hui[- ]?hui|li[- ]?mu|xiao[- ]?(xiao|kun|yun)|google.*(putonghua|普通话|中国大陆)|microsoft.*(xiaoxiao|xiaoyi|yunxi|yunyang)/i.test(
      name,
    )
  )
}

export function isChineseVoice(voice: { lang: string; name: string }): boolean {
  return (
    /zh(-|$)|cmn|chinese|中文|普通话|国语/i.test(voice.lang) ||
    /chinese|ting[- ]?ting|婷婷|mei[- ]?jia|yao[- ]?yao|hui[- ]?hui|li[- ]?mu|xiao[- ]?(xiao|kun|yun)/i.test(
      voice.name,
    )
  )
}

/** macOS may expose the voice as Ting-Ting or 婷婷. */
export const TING_TING_VOICE_PATTERN = /ting[- ]?ting|婷婷/i

export function isEnglishVoice(voice: { lang: string; name: string }): boolean {
  return /^en(-|$)/i.test(voice.lang) || /english|united states|britain|uk/i.test(voice.name)
}

export function voicesForLang(
  voices: Array<{ lang: string; name: string; localService?: boolean; voiceURI?: string }>,
  lang: string,
): typeof voices {
  const isZh = /^zh\b/i.test(lang)
  if (isZh) {
    const chinese = voices.filter(isChineseVoice)
    const mainland = chinese.filter(isMandarinMainlandVoice)
    if (mainland.length > 0) {
      return mainland
    }
    return chinese.filter(
      (v) => !/zh-hk|yue|cantonese|sin[- ]?ji/i.test(`${v.lang} ${v.name}`),
    )
  }
  const us = voices.filter(
    (voice) =>
      /en-US/i.test(voice.lang) || /United States/i.test(voice.name),
  )
  if (us.length > 0) {
    return us
  }
  return voices.filter(isEnglishVoice)
}

export function pickVoiceWithPrefs(
  voices: Array<{
    lang: string
    name: string
    localService?: boolean
    voiceURI?: string
  }>,
  lang: string,
  prefs?: Partial<TtsVoicePrefs> | null,
): (typeof voices)[number] | null {
  const pool = voicesForLang(voices, lang)
  if (pool.length === 0) {
    return null
  }

  const candidates = pool

  if (prefs?.voiceURI) {
    const byUri = candidates.find((v) => v.voiceURI === prefs.voiceURI)
    if (byUri) {
      return byUri
    }
  }
  if (prefs?.voiceName) {
    const wanted = prefs.voiceName
    const byName = candidates.find(
      (v) => v.name.toLowerCase() === wanted.toLowerCase(),
    )
    if (byName) {
      return byName
    }
    if (TING_TING_VOICE_PATTERN.test(wanted)) {
      const tingTing = candidates.find((v) =>
        TING_TING_VOICE_PATTERN.test(v.name),
      )
      if (tingTing) {
        return tingTing
      }
    }
  }

  const isZh = /^zh\b/i.test(lang)
  if (isZh) {
    const preferredNames =
      /yao[- ]?yao|xiao[- ]?xiao|li[- ]?mu|yunxi|yunyang|hui[- ]?hui/i
    return (
      candidates.find((v) => TING_TING_VOICE_PATTERN.test(v.name)) ??
      candidates.find((v) => preferredNames.test(v.name)) ??
      candidates.find((v) => /zh-CN|cmn-Hans/i.test(v.lang)) ??
      candidates.find((v) => v.localService) ??
      candidates[0] ??
      null
    )
  }

  return (
    candidates.find((voice) =>
      /samantha|alex|allison|ava|susan|karen|google us/i.test(voice.name),
    ) ??
    candidates.find((voice) => voice.localService) ??
    candidates[0] ??
    null
  )
}

/** @deprecated use pickVoiceWithPrefs */
export function pickMandarinVoice(
  voices: Array<{ lang: string; name: string; localService?: boolean }>,
): (typeof voices)[number] | null {
  return pickVoiceWithPrefs(voices, 'zh-CN', {})
}

/**
 * Slightly below default for dictation clarity, without the ultra-slow
 * rates that stretch Ting-Ting into a drag.
 */
export function chineseSpeechRate(text: string): number {
  const compact = [...text].filter((ch) => /[\u4e00-\u9fff]/.test(ch)).length
  if (compact <= 2) {
    return 0.84
  }
  if (compact <= 5) {
    return 0.88
  }
  return 0.9
}

/**
 * Speak Mandarin Hanzi — never Latin/pinyin letters.
 * Keep the phrase intact (no char-by-char splitting) so TTS reads real Mandarin.
 * When keepPunctuation is true (释义), retain Chinese pauses like ，。；.
 */
export function prepareChineseSpeechText(
  text: string,
  options: { keepPunctuation?: boolean } = {},
): string {
  const keepPunctuation = options.keepPunctuation === true
  return [...text.trim()]
    .filter((ch) => {
      if (/[\u4e00-\u9fff]/.test(ch)) {
        return true
      }
      return keepPunctuation && /[，。；、！？,.!?;]/.test(ch)
    })
    .join('')
}

export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      resolve([])
      return
    }
    const existing = window.speechSynthesis.getVoices()
    if (existing.length > 0) {
      resolve(existing)
      return
    }
    const onChange = () => {
      window.speechSynthesis.onvoiceschanged = null
      resolve(window.speechSynthesis.getVoices())
    }
    window.speechSynthesis.onvoiceschanged = onChange
    setTimeout(() => {
      window.speechSynthesis.onvoiceschanged = null
      resolve(window.speechSynthesis.getVoices())
    }, 500)
  })
}

export class BrowserTtsAdapter implements TextToSpeech {
  async listVoices(lang = 'zh-CN'): Promise<SpeechSynthesisVoice[]> {
    const voices = await loadVoices()
    return voicesForLang(voices, lang) as SpeechSynthesisVoice[]
  }

  async speak(
    text: string,
    lang = 'en-US',
    options: SpeakOptions = {},
  ): Promise<void> {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      throw new Error('Speech synthesis is not available')
    }

    const voices = await loadVoices()
    const isZh = /^zh\b/i.test(lang)
    const spoken = isZh
      ? prepareChineseSpeechText(text, {
          keepPunctuation: options.keepPunctuation,
        })
      : text
    if (!spoken) {
      throw new Error(
        isZh
          ? 'Chinese TTS requires Hanzi; pinyin-only text is not spoken'
          : 'Empty speech text',
      )
    }

    const prefs = options.prefs ?? null
    const pitch =
      typeof prefs?.pitch === 'number' && Number.isFinite(prefs.pitch)
        ? clampPitch(prefs.pitch)
        : 1
    const baseRate = isZh ? chineseSpeechRate(spoken) : 0.7
    const rate =
      options.rate ??
      effectiveSpeechRate(baseRate, prefs?.rate ?? 1)

    return new Promise((resolve, reject) => {
      if (options.cancelPrevious !== false) {
        window.speechSynthesis.cancel()
      }
      const utterance = new SpeechSynthesisUtterance(spoken)
      utterance.lang = isZh ? 'zh-CN' : lang
      utterance.rate = rate
      utterance.pitch = pitch
      utterance.volume = 1

      const voice = pickVoiceWithPrefs(voices, lang, prefs)
      if (voice) {
        utterance.voice = voice as SpeechSynthesisVoice
        utterance.lang = isZh ? 'zh-CN' : voice.lang || lang
      }

      utterance.onend = () => resolve()
      utterance.onerror = () => reject(new Error('Speech synthesis failed'))
      window.speechSynthesis.speak(utterance)
    })
  }

  cancel(): void {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
  }
}

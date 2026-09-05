import type { Subject } from '@/shared/ipc'
import {
  composeChineseDictationSpeech,
  composeChineseMeaningSpeech,
} from './ChineseDictationSpeech'

/** What bilingual content to speak during dictation. */
export type SpeakContentScope = 'enAndZh' | 'en' | 'zh'

export const SPEAK_CONTENT_SCOPE_OPTIONS: ReadonlyArray<{
  value: SpeakContentScope
  label: string
}> = [
  { value: 'enAndZh', label: '朗读英文和中文' },
  { value: 'en', label: '朗读英文' },
  { value: 'zh', label: '朗读中文' },
]

export const DEFAULT_SPEAK_CONTENT_SCOPE: SpeakContentScope = 'enAndZh'

export function normalizeSpeakContentScope(
  input: unknown,
): SpeakContentScope {
  if (input === 'en' || input === 'zh' || input === 'enAndZh') {
    return input
  }
  return DEFAULT_SPEAK_CONTENT_SCOPE
}

export interface DictationSpeechUtterance {
  text: string
  lang: 'en-US' | 'zh-CN'
  keepPunctuation?: boolean
}

/**
 * Build the ordered TTS utterances for one dictation item.
 * English subject: spelling is English, meaning is Chinese.
 * Chinese subject: 生字/生词 tip, then「它的意思是…」when a gloss exists.
 */
export function planDictationSpeech(input: {
  subject: Subject
  spelling: string
  meaning: string | null | undefined
  scope: SpeakContentScope
}): DictationSpeechUtterance[] {
  const scope = normalizeSpeakContentScope(input.scope)
  const wantsEn = scope === 'en' || scope === 'enAndZh'
  const wantsZh = scope === 'zh' || scope === 'enAndZh'
  const utterances: DictationSpeechUtterance[] = []
  const spelling = input.spelling.trim()
  const meaning = input.meaning?.trim() ?? ''

  if (input.subject === 'en') {
    if (wantsEn && spelling) {
      utterances.push({ text: spelling, lang: 'en-US' })
    }
    if (wantsZh && meaning) {
      const glossSpeech = composeChineseMeaningSpeech(meaning)
      if (glossSpeech) {
        utterances.push({
          text: glossSpeech,
          lang: 'zh-CN',
          keepPunctuation: true,
        })
      }
    }
    return utterances
  }

  if (wantsZh) {
    const tip = composeChineseDictationSpeech(spelling, meaning)
    if (tip) {
      utterances.push({
        text: tip,
        lang: 'zh-CN',
        keepPunctuation: true,
      })
    }
    if (meaning && meaning !== spelling) {
      const glossSpeech = composeChineseMeaningSpeech(meaning)
      if (glossSpeech) {
        utterances.push({
          text: glossSpeech,
          lang: 'zh-CN',
          keepPunctuation: true,
        })
      }
    }
  }

  return utterances
}

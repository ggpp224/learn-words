import { describe, expect, it } from 'vitest'
import {
  clampPitch,
  clampRate,
  effectiveSpeechRate,
  normalizeTtsPrefs,
  prefsForDictationUtterance,
} from '../TtsVoicePrefs'

describe('TtsVoicePrefs', () => {
  it('normalizes and clamps pitch and rate', () => {
    expect(clampPitch(3)).toBe(2)
    expect(clampPitch(0.1)).toBe(0.5)
    expect(clampRate(0.2)).toBe(0.5)
    expect(clampRate(2)).toBe(1.8)
    expect(
      normalizeTtsPrefs({ pitch: 1.4, rate: 0.8 }),
    ).toEqual(
      expect.objectContaining({
        pitch: 1.4,
        rate: 0.8,
        speakScope: 'enAndZh',
      }),
    )
    expect(normalizeTtsPrefs({ pitch: 9 }).pitch).toBe(2)
    expect(normalizeTtsPrefs({ speakScope: 'en' }).speakScope).toBe('en')
  })

  it('scales base speech rate by user multiplier', () => {
    expect(effectiveSpeechRate(0.5, 1)).toBe(0.5)
    expect(effectiveSpeechRate(0.5, 0.8)).toBe(0.4)
    expect(effectiveSpeechRate(0.7, 1.5)).toBe(1.05)
  })

  it('forces Ting-Ting for Chinese segments during English dictation', () => {
    const prefs = normalizeTtsPrefs({
      voiceURI: 'com.apple.voice.samantha',
      voiceName: 'Samantha',
      pitch: 1.4,
      rate: 0.7,
    })
    expect(prefsForDictationUtterance('en', 'zh-CN', prefs)).toEqual(
      expect.objectContaining({
        voiceURI: null,
        voiceName: 'Ting-Ting',
        pitch: 1,
        rate: 1,
      }),
    )
    expect(prefsForDictationUtterance('en', 'en-US', prefs).voiceName).toBe(
      'Samantha',
    )
    expect(prefsForDictationUtterance('zh', 'zh-CN', prefs).voiceName).toBe(
      'Samantha',
    )
  })
})

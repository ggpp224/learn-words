import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_TTS_PREFS,
  normalizeTtsPrefs,
} from '@/domain/TtsVoicePrefs'

const STORAGE_KEY = 'learn-words.tts-settings'

describe('tts settings persistence shape', () => {
  const memory = new Map<string, string>()

  beforeEach(() => {
    memory.clear()
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => memory.get(key) ?? null,
        setItem: (key: string, value: string) => {
          memory.set(key, value)
        },
        removeItem: (key: string) => {
          memory.delete(key)
        },
      },
    })
  })

  it('round-trips per-subject pitch rate and voice', () => {
    const payload = {
      bySubject: {
        zh: normalizeTtsPrefs({
          pitch: 0.9,
          rate: 0.8,
          voiceURI: 'limu',
          voiceName: 'Li-Mu',
        }),
        en: normalizeTtsPrefs({
          ...DEFAULT_TTS_PREFS,
          pitch: 1.2,
          rate: 1.1,
        }),
      },
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).toBeTruthy()
    expect(JSON.parse(raw!)).toEqual(payload)
  })
})

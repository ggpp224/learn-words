import { create } from 'zustand'
import type { Subject } from '@/shared/ipc'
import {
  DEFAULT_TTS_PREFS,
  normalizeTtsPrefs,
  type TtsVoicePrefs,
} from '@/domain/TtsVoicePrefs'

const STORAGE_KEY = 'learn-words.tts-settings'

interface PersistedTtsSettings {
  bySubject: Partial<Record<Subject, TtsVoicePrefs>>
}

interface TtsSettingsState {
  bySubject: Record<Subject, TtsVoicePrefs>
  prefsFor: (subject: Subject) => TtsVoicePrefs
  setPitch: (subject: Subject, pitch: number) => void
  setRate: (subject: Subject, rate: number) => void
  setVoice: (
    subject: Subject,
    voice: { voiceURI: string | null; voiceName: string | null },
  ) => void
  setSpeakScope: (subject: Subject, speakScope: TtsVoicePrefs['speakScope']) => void
  /** Replace all prefs for a subject in one write (dialog confirm). */
  replacePrefs: (subject: Subject, prefs: TtsVoicePrefs) => void
  reset: (subject: Subject) => void
}

function readPersisted(): PersistedTtsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { bySubject: {} }
    }
    const parsed = JSON.parse(raw) as PersistedTtsSettings
    if (!parsed || typeof parsed !== 'object') {
      return { bySubject: {} }
    }
    return {
      bySubject: {
        en: parsed.bySubject?.en
          ? normalizeTtsPrefs(parsed.bySubject.en)
          : undefined,
        zh: parsed.bySubject?.zh
          ? normalizeTtsPrefs(parsed.bySubject.zh)
          : undefined,
      },
    }
  } catch {
    return { bySubject: {} }
  }
}

function writePersisted(bySubject: Record<Subject, TtsVoicePrefs>): void {
  try {
    const payload: PersistedTtsSettings = {
      bySubject: {
        en: normalizeTtsPrefs(bySubject.en),
        zh: normalizeTtsPrefs(bySubject.zh),
      },
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore quota / private mode
  }
}

const saved =
  typeof localStorage !== 'undefined' ? readPersisted() : { bySubject: {} }

const initialBySubject: Record<Subject, TtsVoicePrefs> = {
  en: normalizeTtsPrefs(saved.bySubject.en ?? DEFAULT_TTS_PREFS),
  zh: normalizeTtsPrefs(saved.bySubject.zh ?? DEFAULT_TTS_PREFS),
}

function persist(
  get: () => TtsSettingsState,
  patch: Partial<Record<Subject, TtsVoicePrefs>>,
): Record<Subject, TtsVoicePrefs> {
  const next = {
    ...get().bySubject,
    ...patch,
  }
  writePersisted(next)
  return next
}

export const useTtsSettingsStore = create<TtsSettingsState>((set, get) => ({
  bySubject: initialBySubject,

  prefsFor(subject) {
    return get().bySubject[subject] ?? DEFAULT_TTS_PREFS
  },

  setPitch(subject, pitch) {
    const current = get().prefsFor(subject)
    set({
      bySubject: persist(get, {
        [subject]: normalizeTtsPrefs({ ...current, pitch }),
      }),
    })
  },

  setRate(subject, rate) {
    const current = get().prefsFor(subject)
    set({
      bySubject: persist(get, {
        [subject]: normalizeTtsPrefs({ ...current, rate }),
      }),
    })
  },

  setVoice(subject, voice) {
    const current = get().prefsFor(subject)
    set({
      bySubject: persist(get, {
        [subject]: normalizeTtsPrefs({
          ...current,
          voiceURI: voice.voiceURI,
          voiceName: voice.voiceName,
        }),
      }),
    })
  },

  setSpeakScope(subject, speakScope) {
    const current = get().prefsFor(subject)
    set({
      bySubject: persist(get, {
        [subject]: normalizeTtsPrefs({ ...current, speakScope }),
      }),
    })
  },

  replacePrefs(subject, prefs) {
    set({
      bySubject: persist(get, {
        [subject]: normalizeTtsPrefs(prefs),
      }),
    })
  },

  reset(subject) {
    set({
      bySubject: persist(get, {
        [subject]: { ...DEFAULT_TTS_PREFS },
      }),
    })
  },
}))

export { STORAGE_KEY as TTS_SETTINGS_STORAGE_KEY }

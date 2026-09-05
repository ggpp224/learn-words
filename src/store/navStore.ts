import { create } from 'zustand'
import type { Subject } from '@/shared/ipc'

export type AppTab = 'wordbank' | 'dictation' | 'wrongbook'

const NAV_STORAGE_KEY = 'learn-words.nav'

interface PersistedNav {
  subject: Subject
  tab: AppTab
}

interface NavState {
  subject: Subject
  tab: AppTab
  setSubject: (subject: Subject) => void
  setTab: (tab: AppTab) => void
}

function readPersistedNav(): PersistedNav | null {
  try {
    const raw = localStorage.getItem(NAV_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as PersistedNav
    if (
      (parsed.subject !== 'en' && parsed.subject !== 'zh') ||
      (parsed.tab !== 'wordbank' &&
        parsed.tab !== 'dictation' &&
        parsed.tab !== 'wrongbook')
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function writePersistedNav(nav: PersistedNav): void {
  try {
    localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(nav))
  } catch {
    // ignore
  }
}

const saved = typeof localStorage !== 'undefined' ? readPersistedNav() : null

export const useNavStore = create<NavState>((set, get) => ({
  subject: saved?.subject ?? 'en',
  tab: saved?.tab ?? 'wordbank',

  setSubject(subject) {
    set({ subject })
    writePersistedNav({ subject, tab: get().tab })
  },

  setTab(tab) {
    set({ tab })
    writePersistedNav({ subject: get().subject, tab })
  },
}))

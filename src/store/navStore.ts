import { create } from 'zustand'
import type { Subject } from '@/shared/ipc'

export type AppTab =
  | 'wordbank'
  | 'dictation'
  | 'wrongbook'
  | 'shadow'
  | 'dialogue'
  | 'tapread'

const NAV_STORAGE_KEY = 'learn-words.nav'

const ALL_TABS: AppTab[] = [
  'wordbank',
  'dictation',
  'wrongbook',
  'shadow',
  'dialogue',
  'tapread',
]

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

function isAppTab(value: unknown): value is AppTab {
  return typeof value === 'string' && ALL_TABS.includes(value as AppTab)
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
      !isAppTab(parsed.tab)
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

function tabForSubject(subject: Subject, tab: AppTab): AppTab {
  if (
    subject === 'zh' &&
    (tab === 'shadow' || tab === 'dialogue' || tab === 'tapread')
  ) {
    return 'wordbank'
  }
  // Legacy: 跟读 / 点读 已并入「课文」
  if (tab === 'tapread' || tab === 'shadow') {
    return 'dialogue'
  }
  return tab
}

const saved = typeof localStorage !== 'undefined' ? readPersistedNav() : null

export const useNavStore = create<NavState>((set, get) => ({
  subject: saved?.subject ?? 'en',
  tab: saved
    ? tabForSubject(saved.subject, saved.tab)
    : 'wordbank',

  setSubject(subject) {
    const tab = tabForSubject(subject, get().tab)
    set({ subject, tab })
    writePersistedNav({ subject, tab })
  },

  setTab(tab) {
    const next = tabForSubject(get().subject, tab)
    set({ tab: next })
    writePersistedNav({ subject: get().subject, tab: next })
  },
}))

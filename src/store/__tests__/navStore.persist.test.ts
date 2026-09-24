import { beforeEach, describe, expect, it } from 'vitest'

const NAV_STORAGE_KEY = 'learn-words.nav'

type Subject = 'en' | 'zh'
type AppTab =
  | 'wordbank'
  | 'dictation'
  | 'wrongbook'
  | 'shadow'
  | 'dialogue'
  | 'tapread'

interface PersistedNav {
  subject: Subject
  tab: AppTab
}

const VALID_TABS: AppTab[] = [
  'wordbank',
  'dictation',
  'wrongbook',
  'shadow',
  'dialogue',
  'tapread',
]

function readPersistedNav(storage: Storage): PersistedNav | null {
  try {
    const raw = storage.getItem(NAV_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as PersistedNav
    if (
      (parsed.subject !== 'en' && parsed.subject !== 'zh') ||
      !VALID_TABS.includes(parsed.tab)
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function writePersistedNav(storage: Storage, nav: PersistedNav): void {
  storage.setItem(NAV_STORAGE_KEY, JSON.stringify(nav))
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null
    },
    key(index: number) {
      return [...map.keys()][index] ?? null
    },
    removeItem(key: string) {
      map.delete(key)
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
  }
}

describe('nav persistence round-trip', () => {
  let storage: Storage

  beforeEach(() => {
    storage = createMemoryStorage()
  })

  it('persists subject and tab', () => {
    writePersistedNav(storage, { subject: 'zh', tab: 'wrongbook' })
    expect(readPersistedNav(storage)).toEqual({
      subject: 'zh',
      tab: 'wrongbook',
    })
  })

  it('returns null for invalid payload', () => {
    storage.setItem(NAV_STORAGE_KEY, JSON.stringify({ subject: 'fr', tab: 'x' }))
    expect(readPersistedNav(storage)).toBeNull()
  })

  it('round-trips en wordbank default path', () => {
    writePersistedNav(storage, { subject: 'en', tab: 'dictation' })
    const again = readPersistedNav(storage)
    expect(again?.subject).toBe('en')
    expect(again?.tab).toBe('dictation')
  })
})

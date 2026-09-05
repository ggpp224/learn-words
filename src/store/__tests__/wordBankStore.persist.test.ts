import { describe, expect, it, beforeEach, afterEach } from 'vitest'

const STORAGE_KEY = 'learn-words.wordbank-selection'

describe('wordbank selection persistence shape', () => {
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

  afterEach(() => {
    memory.clear()
  })

  it('round-trips per-subject wordbook name and filter', () => {
    const payload = {
      bySubject: {
        en: {
          wordbookName: '北师大版小学英语（三年级起点）',
          filter: { grade: 3, term: 1, unit: 2, lesson: 1 },
        },
        zh: {
          wordbookName: '小学语文：统编版',
          filter: { grade: 1, term: 1, entryKind: 'char' },
        },
      },
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).toBeTruthy()
    expect(JSON.parse(raw!)).toEqual(payload)
  })
})

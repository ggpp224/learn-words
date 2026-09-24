import { beforeEach, describe, expect, it, vi } from 'vitest'

const STORAGE_KEY = 'learn-words.wordbank-selection'

describe('wordBankStore custom book helpers', () => {
  const memory = new Map<string, string>()

  beforeEach(() => {
    memory.clear()
    vi.resetModules()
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

  it('isCustomBook reflects selected wordbook origin', async () => {
    const api = {
      ensureSeedData: vi.fn(async () => ({ seeded: false, wordbookId: 1 })),
      listWordbooks: vi.fn(async () => [
        {
          id: 1,
          name: '小学语文：统编版',
          createdAt: 1,
          wordCount: 10,
          subject: 'zh' as const,
          origin: 'seed' as const,
        },
        {
          id: 2,
          name: '我的生字',
          createdAt: 2,
          wordCount: 0,
          subject: 'zh' as const,
          origin: 'custom' as const,
        },
      ]),
      listWordsByBook: vi.fn(async () => []),
      createWordbook: vi.fn(),
      deleteWordbook: vi.fn(),
      importWords: vi.fn(),
    }
    ;(globalThis as unknown as { window: { learnWords: typeof api } }).window = {
      learnWords: api,
    }

    const { useWordBankStore } = await import('@/store/wordBankStore')
    useWordBankStore.setState({
      subject: 'zh',
      wordbooks: [],
      selectedWordbookId: null,
      words: [],
      filter: {},
      filteredCount: 0,
      loading: false,
      error: null,
    })

    await useWordBankStore.getState().setSubject('zh')
    await useWordBankStore.getState().selectWordbook(2)
    expect(useWordBankStore.getState().isCustomBook()).toBe(true)
    expect(useWordBankStore.getState().isScopedBook()).toBe(false)

    await useWordBankStore.getState().selectWordbook(1)
    expect(useWordBankStore.getState().isCustomBook()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBeTruthy()
  })
})

import { create } from 'zustand'
import type { Wordbook } from '@/shared/ipc'

interface WordBankState {
  wordbooks: Wordbook[]
  selectedWordbookId: number | null
  loading: boolean
  error: string | null
  load: () => Promise<void>
  selectWordbook: (id: number) => void
}

export const useWordBankStore = create<WordBankState>((set, get) => ({
  wordbooks: [],
  selectedWordbookId: null,
  loading: false,
  error: null,

  async load() {
    set({ loading: true, error: null })
    try {
      await window.learnWords.ensureSeedData()
      const wordbooks = await window.learnWords.listWordbooks()
      const selected =
        get().selectedWordbookId ?? wordbooks[0]?.id ?? null
      set({
        wordbooks,
        selectedWordbookId: selected,
        loading: false,
      })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '加载词库失败',
      })
    }
  },

  selectWordbook(id: number) {
    set({ selectedWordbookId: id })
  },
}))

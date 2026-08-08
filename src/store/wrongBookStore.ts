import { create } from 'zustand'
import type { WrongWord } from '@/shared/ipc'

interface WrongBookState {
  items: WrongWord[]
  loading: boolean
  error: string | null
  load: () => Promise<void>
}

export const useWrongBookStore = create<WrongBookState>((set) => ({
  items: [],
  loading: false,
  error: null,

  async load() {
    set({ loading: true, error: null })
    try {
      const items = await window.learnWords.listWrongWords()
      set({ items, loading: false })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '加载错词本失败',
      })
    }
  },
}))

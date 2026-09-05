import { create } from 'zustand'
import type { Subject, WrongWord } from '@/shared/ipc'

interface WrongBookState {
  subject: Subject
  items: WrongWord[]
  loading: boolean
  error: string | null
  setSubject: (subject: Subject) => Promise<void>
  load: () => Promise<void>
}

export const useWrongBookStore = create<WrongBookState>((set, get) => ({
  subject: 'en',
  items: [],
  loading: false,
  error: null,

  async setSubject(subject) {
    set({ subject })
    await get().load()
  },

  async load() {
    set({ loading: true, error: null })
    try {
      const items = await window.learnWords.listWrongWords(get().subject)
      set({ items, loading: false })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '加载错词本失败',
      })
    }
  },
}))

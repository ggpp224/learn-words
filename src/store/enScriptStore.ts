import { create } from 'zustand'
import type {
  EnScript,
  EnScriptImportInput,
  EnScriptLine,
  EnScriptPage,
} from '@/shared/ipc'

interface EnScriptState {
  scripts: EnScript[]
  selectedId: number | null
  lines: EnScriptLine[]
  pages: EnScriptPage[]
  loading: boolean
  error: string | null
  load: () => Promise<void>
  select: (scriptId: number | null) => Promise<void>
  importScript: (input: EnScriptImportInput) => Promise<void>
  remove: (scriptId: number) => Promise<void>
  clearAll: () => Promise<number>
  attachPagesFromBook: (folderPath?: string | null) => Promise<number>
  attachPages: (pagePaths: string[]) => Promise<number>
}

export const useEnScriptStore = create<EnScriptState>((set, get) => ({
  scripts: [],
  selectedId: null,
  lines: [],
  pages: [],
  loading: false,
  error: null,

  async load() {
    set({ loading: true, error: null })
    try {
      const scripts = await window.learnWords.listEnScripts()
      const selectedId = get().selectedId
      const stillThere =
        selectedId != null && scripts.some((s) => s.id === selectedId)
      set({
        scripts,
        selectedId: stillThere ? selectedId : (scripts[0]?.id ?? null),
        loading: false,
      })
      const nextId = get().selectedId
      if (nextId != null) {
        await get().select(nextId)
      } else {
        set({ lines: [], pages: [] })
      }
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '加载课文失败',
      })
    }
  },

  async select(scriptId) {
    if (scriptId == null) {
      set({ selectedId: null, lines: [], pages: [] })
      return
    }
    set({ loading: true, error: null, selectedId: scriptId })
    try {
      const detail = await window.learnWords.getEnScript(scriptId)
      set({
        lines: detail.lines,
        pages: detail.pages,
        scripts: get().scripts.map((s) =>
          s.id === scriptId ? detail.script : s,
        ),
        loading: false,
      })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '打开课文失败',
      })
    }
  },

  async importScript(input) {
    set({ loading: true, error: null })
    try {
      const result = await window.learnWords.importEnScript(input)
      await get().load()
      await get().select(result.scriptId)
      set({ loading: false })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '导入失败',
      })
      throw error
    }
  },

  async remove(scriptId) {
    set({ loading: true, error: null })
    try {
      await window.learnWords.deleteEnScript(scriptId)
      if (get().selectedId === scriptId) {
        set({ selectedId: null, lines: [], pages: [] })
      }
      await get().load()
      set({ loading: false })
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '删除失败',
      })
      throw error
    }
  },

  async clearAll() {
    set({ loading: true, error: null })
    try {
      const result = await window.learnWords.clearAllEnScripts()
      set({ selectedId: null, lines: [], pages: [], scripts: [] })
      await get().load()
      set({ loading: false })
      return result.cleared
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '清空失败',
      })
      throw error
    }
  },

  async attachPagesFromBook(folderPath) {
    const scriptId = get().selectedId
    if (scriptId == null) {
      throw new Error('请先选择课文')
    }
    set({ loading: true, error: null })
    try {
      const result = await window.learnWords.attachEnScriptPagesFromBook(
        scriptId,
        folderPath ?? null,
      )
      await get().select(scriptId)
      set({ loading: false })
      return result.pageCount
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '关联课页失败',
      })
      throw error
    }
  },

  async attachPages(pagePaths) {
    const scriptId = get().selectedId
    if (scriptId == null) {
      throw new Error('请先选择课文')
    }
    set({ loading: true, error: null })
    try {
      const result = await window.learnWords.attachEnScriptPages(
        scriptId,
        pagePaths,
      )
      await get().select(scriptId)
      set({ loading: false })
      return result.pageCount
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '关联课页失败',
      })
      throw error
    }
  },
}))

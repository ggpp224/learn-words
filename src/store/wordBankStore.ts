import { create } from 'zustand'
import type { EntryKind, Subject, Word, Wordbook, WordListFilter } from '@/shared/ipc'

export const BNU_WORDBOOK_NAME = '北师大版小学英语（三年级起点）'
export const CHINESE_WORDBOOK_NAME = '小学语文：统编版'

const SELECTION_STORAGE_KEY = 'learn-words.wordbank-selection'

interface PersistedSelection {
  bySubject: Partial<
    Record<
      Subject,
      {
        wordbookName: string
        filter: WordListFilter
      }
    >
  >
}

interface WordBankState {
  subject: Subject
  wordbooks: Wordbook[]
  selectedWordbookId: number | null
  words: Word[]
  filter: WordListFilter
  filteredCount: number
  loading: boolean
  error: string | null
  setSubject: (subject: Subject) => Promise<void>
  load: () => Promise<void>
  selectWordbook: (
    id: number,
    options?: { resetFilter?: boolean },
  ) => Promise<void>
  setFilter: (
    partial: WordListFilter,
    options?: { cascade?: boolean },
  ) => Promise<void>
  clearFilter: () => void
  createCustomWordbook: (name: string) => Promise<Wordbook>
  deleteSelectedWordbook: () => Promise<void>
  importEntries: (
    entries: Array<{
      spelling: string
      entryKind?: EntryKind | null
      meaning?: string | null
    }>,
  ) => Promise<{ imported: number; skipped: number }>
  isScopedBook: () => boolean
  isCustomBook: () => boolean
  availableGrades: () => number[]
  availableTerms: () => number[]
  availableUnits: () => number[]
  availableLessons: () => number[]
}

function uniqueSorted(values: Array<number | null | undefined>): number[] {
  return [...new Set(values.filter((v): v is number => v != null))].sort(
    (a, b) => a - b,
  )
}

function cleanFilter(filter: WordListFilter): WordListFilter {
  const cleaned: WordListFilter = {}
  if (filter.grade != null) cleaned.grade = filter.grade
  if (filter.term != null) cleaned.term = filter.term
  if (filter.unit != null) cleaned.unit = filter.unit
  if (filter.lesson != null) cleaned.lesson = filter.lesson
  if (filter.entryKind === 'char' || filter.entryKind === 'word') {
    cleaned.entryKind = filter.entryKind
  }
  return cleaned
}

function readPersistedSelection(): PersistedSelection {
  try {
    const raw = localStorage.getItem(SELECTION_STORAGE_KEY)
    if (!raw) {
      return { bySubject: {} }
    }
    const parsed = JSON.parse(raw) as PersistedSelection & {
      wordbookName?: string
      filter?: WordListFilter
    }
    if (parsed.bySubject && typeof parsed.bySubject === 'object') {
      return { bySubject: parsed.bySubject }
    }
    // Legacy single-selection format → treat as English.
    if (typeof parsed.wordbookName === 'string') {
      return {
        bySubject: {
          en: {
            wordbookName: parsed.wordbookName,
            filter: cleanFilter(parsed.filter ?? {}),
          },
        },
      }
    }
    return { bySubject: {} }
  } catch {
    return { bySubject: {} }
  }
}

function writePersistedSelection(selection: PersistedSelection): void {
  try {
    localStorage.setItem(SELECTION_STORAGE_KEY, JSON.stringify(selection))
  } catch {
    // ignore quota / private mode
  }
}

function persistCurrent(get: () => WordBankState): void {
  const { subject, wordbooks, selectedWordbookId, filter } = get()
  const book = wordbooks.find((b) => b.id === selectedWordbookId)
  if (!book) {
    return
  }
  const all = readPersistedSelection()
  all.bySubject[subject] = {
    wordbookName: book.name,
    filter: get().isScopedBook() ? cleanFilter(filter) : {},
  }
  writePersistedSelection(all)
}

function defaultWordbookId(wordbooks: Wordbook[], subject: Subject): number | null {
  if (subject === 'zh') {
    return (
      wordbooks.find((b) => b.name === CHINESE_WORDBOOK_NAME)?.id ??
      wordbooks[0]?.id ??
      null
    )
  }
  return (
    wordbooks.find((b) => b.name === BNU_WORDBOOK_NAME)?.id ??
    wordbooks[0]?.id ??
    null
  )
}

export const useWordBankStore = create<WordBankState>((set, get) => ({
  subject: 'en',
  wordbooks: [],
  selectedWordbookId: null,
  words: [],
  filter: {},
  filteredCount: 0,
  loading: false,
  error: null,

  async setSubject(subject) {
    if (get().subject === subject && get().wordbooks.length > 0) {
      return
    }
    set({ subject })
    await get().load()
  },

  async load() {
    const subject = get().subject
    set({ loading: true, error: null })
    try {
      await window.learnWords.ensureSeedData()
      const wordbooks = await window.learnWords.listWordbooks(subject)
      const saved = readPersistedSelection().bySubject[subject]
      const selected =
        wordbooks.find((b) => b.name === saved?.wordbookName)?.id ??
        defaultWordbookId(wordbooks, subject)

      set({ wordbooks, loading: false })

      if (selected == null) {
        set({ selectedWordbookId: null, words: [], filteredCount: 0, filter: {} })
        return
      }

      await get().selectWordbook(selected, { resetFilter: false })

      if (
        get().isScopedBook() &&
        saved?.filter &&
        Object.keys(saved.filter).length > 0
      ) {
        await get().setFilter(saved.filter, { cascade: false })
      } else {
        persistCurrent(get)
      }
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '加载词库失败',
      })
    }
  },

  async selectWordbook(id, options) {
    const resetFilter = options?.resetFilter !== false
    set({
      selectedWordbookId: id,
      filter: resetFilter ? {} : get().filter,
      loading: true,
      error: null,
    })
    try {
      const words = await window.learnWords.listWordsByBook(id)
      const filter = resetFilter ? {} : cleanFilter(get().filter)
      const filtered = await window.learnWords.listWordsByBook(id, filter)
      set({
        words,
        filter,
        filteredCount: filtered.length,
        loading: false,
      })
      persistCurrent(get)
    } catch (error) {
      set({
        loading: false,
        words: [],
        filteredCount: 0,
        error: error instanceof Error ? error.message : '加载单词失败',
      })
    }
  },

  async setFilter(partial, options) {
    const cascade = options?.cascade !== false
    const next: WordListFilter = { ...get().filter, ...partial }

    if (cascade) {
      if ('grade' in partial) {
        next.term = null
        next.unit = null
        next.lesson = null
      } else if ('term' in partial) {
        next.unit = null
        next.lesson = null
      } else if ('unit' in partial) {
        next.lesson = null
      }
    }

    const cleaned = cleanFilter(next)
    const id = get().selectedWordbookId
    if (id == null) {
      set({ filter: cleaned, filteredCount: 0 })
      return
    }
    set({ filter: cleaned, loading: true })
    try {
      const filtered = await window.learnWords.listWordsByBook(id, cleaned)
      set({ filteredCount: filtered.length, loading: false })
      persistCurrent(get)
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : '筛选失败',
      })
    }
  },

  clearFilter() {
    void get().setFilter(
      {
        grade: null,
        term: null,
        unit: null,
        lesson: null,
        entryKind: null,
      },
      { cascade: false },
    )
  },

  async createCustomWordbook(name) {
    set({ loading: true, error: null })
    try {
      const book = await window.learnWords.createWordbook(name, 'zh')
      await get().load()
      await get().selectWordbook(book.id)
      set({ loading: false })
      return book
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '新建生字库失败'
      set({ loading: false, error: message })
      throw error
    }
  },

  async deleteSelectedWordbook() {
    const id = get().selectedWordbookId
    const book = get().wordbooks.find((b) => b.id === id)
    if (!book || book.origin !== 'custom') {
      throw new Error('只能删除自定义生字库')
    }
    set({ loading: true, error: null })
    try {
      await window.learnWords.deleteWordbook(book.id)
      set({ selectedWordbookId: null, words: [], filteredCount: 0 })
      await get().load()
      set({ loading: false })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '删除生字库失败'
      set({ loading: false, error: message })
      throw error
    }
  },

  async importEntries(entries) {
    const id = get().selectedWordbookId
    const book = get().wordbooks.find((b) => b.id === id)
    if (!book || book.origin !== 'custom') {
      throw new Error('只能向自定义生字库导入')
    }
    set({ loading: true, error: null })
    try {
      const result = await window.learnWords.importWords(book.id, entries)
      await get().selectWordbook(book.id, { resetFilter: false })
      set({ loading: false })
      return result
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '导入失败'
      set({ loading: false, error: message })
      throw error
    }
  },

  isScopedBook() {
    const id = get().selectedWordbookId
    const book = get().wordbooks.find((b) => b.id === id)
    return (
      book?.name === BNU_WORDBOOK_NAME || book?.name === CHINESE_WORDBOOK_NAME
    )
  },

  isCustomBook() {
    const id = get().selectedWordbookId
    const book = get().wordbooks.find((b) => b.id === id)
    return book?.origin === 'custom'
  },

  availableGrades() {
    return uniqueSorted(get().words.map((w) => w.grade))
  },

  availableTerms() {
    const { words, filter } = get()
    return uniqueSorted(
      words
        .filter((w) => filter.grade == null || w.grade === filter.grade)
        .map((w) => w.term),
    )
  },

  availableUnits() {
    const { words, filter } = get()
    return uniqueSorted(
      words
        .filter(
          (w) =>
            (filter.grade == null || w.grade === filter.grade) &&
            (filter.term == null || w.term === filter.term),
        )
        .map((w) => w.unit),
    )
  },

  availableLessons() {
    const { words, filter } = get()
    return uniqueSorted(
      words
        .filter(
          (w) =>
            (filter.grade == null || w.grade === filter.grade) &&
            (filter.term == null || w.term === filter.term) &&
            (filter.unit == null || w.unit === filter.unit),
        )
        .map((w) => w.lesson),
    )
  },
}))

export type { EntryKind }

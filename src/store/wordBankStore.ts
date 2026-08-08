import { create } from 'zustand'
import type { Word, Wordbook, WordListFilter } from '@/shared/ipc'

export const BNU_WORDBOOK_NAME = '北师大版小学英语（三年级起点）'

const SELECTION_STORAGE_KEY = 'learn-words.wordbank-selection'

interface PersistedSelection {
  wordbookName: string
  filter: WordListFilter
}

interface WordBankState {
  wordbooks: Wordbook[]
  selectedWordbookId: number | null
  words: Word[]
  filter: WordListFilter
  filteredCount: number
  loading: boolean
  error: string | null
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
  isScopedBook: () => boolean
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
  return cleaned
}

function readPersistedSelection(): PersistedSelection | null {
  try {
    const raw = localStorage.getItem(SELECTION_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw) as PersistedSelection
    if (!parsed || typeof parsed.wordbookName !== 'string') {
      return null
    }
    return {
      wordbookName: parsed.wordbookName,
      filter: cleanFilter(parsed.filter ?? {}),
    }
  } catch {
    return null
  }
}

function writePersistedSelection(selection: PersistedSelection): void {
  try {
    localStorage.setItem(
      SELECTION_STORAGE_KEY,
      JSON.stringify({
        wordbookName: selection.wordbookName,
        filter: cleanFilter(selection.filter),
      }),
    )
  } catch {
    // ignore quota / private mode
  }
}

function persistCurrent(get: () => WordBankState): void {
  const { wordbooks, selectedWordbookId, filter } = get()
  const book = wordbooks.find((b) => b.id === selectedWordbookId)
  if (!book) {
    return
  }
  writePersistedSelection({
    wordbookName: book.name,
    filter: book.name === BNU_WORDBOOK_NAME ? filter : {},
  })
}

export const useWordBankStore = create<WordBankState>((set, get) => ({
  wordbooks: [],
  selectedWordbookId: null,
  words: [],
  filter: {},
  filteredCount: 0,
  loading: false,
  error: null,

  async load() {
    set({ loading: true, error: null })
    try {
      await window.learnWords.ensureSeedData()
      const wordbooks = await window.learnWords.listWordbooks()
      const saved = readPersistedSelection()
      const selected =
        wordbooks.find((b) => b.name === saved?.wordbookName)?.id ??
        get().selectedWordbookId ??
        wordbooks.find((b) => b.name === BNU_WORDBOOK_NAME)?.id ??
        wordbooks[0]?.id ??
        null

      set({ wordbooks, loading: false })

      if (selected == null) {
        set({ selectedWordbookId: null, words: [], filteredCount: 0 })
        return
      }

      await get().selectWordbook(selected, { resetFilter: false })

      const book = get().wordbooks.find((b) => b.id === selected)
      if (
        book?.name === BNU_WORDBOOK_NAME &&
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
      },
      { cascade: false },
    )
  },

  isScopedBook() {
    const id = get().selectedWordbookId
    const book = get().wordbooks.find((b) => b.id === id)
    return book?.name === BNU_WORDBOOK_NAME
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

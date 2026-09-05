import type { EntryKind, WordListFilter } from '@/shared/ipc'

export interface ScopedWord {
  grade: number | null
  term: number | null
  unit: number | null
  lesson: number | null
  entryKind?: EntryKind | null
}

export const WordScopeFilter = {
  match<T extends ScopedWord>(word: T, filter: WordListFilter = {}): boolean {
    if (filter.grade != null && word.grade !== filter.grade) {
      return false
    }
    if (filter.term != null && word.term !== filter.term) {
      return false
    }
    if (filter.unit != null && word.unit !== filter.unit) {
      return false
    }
    if (filter.lesson != null && word.lesson !== filter.lesson) {
      return false
    }
    if (
      filter.entryKind != null &&
      (word.entryKind ?? null) !== filter.entryKind
    ) {
      return false
    }
    return true
  },

  filter<T extends ScopedWord>(words: T[], filter: WordListFilter = {}): T[] {
    return words.filter((word) => WordScopeFilter.match(word, filter))
  },
}

export type ChineseEntryKind = 'char' | 'word'

export interface ChineseWordSeed {
  grade: number
  term: number
  unit: number
  lesson: number
  unitTitle: string
  entryKind: ChineseEntryKind
  spelling: string
  phonetic: string | null
  meaning: string
}

/** Compact tuple: [spelling, meaning, phonetic?] */
export type ChineseTuple = [string, string] | [string, string, string]

export function lessonEntries(
  grade: number,
  term: number,
  unit: number,
  lesson: number,
  unitTitle: string,
  chars: ChineseTuple[],
  words: ChineseTuple[] = [],
): ChineseWordSeed[] {
  const toSeed = (
    entryKind: ChineseEntryKind,
    items: ChineseTuple[],
  ): ChineseWordSeed[] =>
    items.map(([spelling, meaning, phonetic]) => ({
      grade,
      term,
      unit,
      lesson,
      unitTitle,
      entryKind,
      spelling,
      meaning,
      phonetic: phonetic ?? null,
    }))

  return [...toSeed('char', chars), ...toSeed('word', words)]
}

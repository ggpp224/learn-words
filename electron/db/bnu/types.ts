export interface BnuWordSeed {
  grade: number
  term: number
  unit: number
  lesson: number
  unitTitle: string
  spelling: string
  phonetic: string | null
  meaning: string
}

/** Compact tuple: [spelling, meaning, phonetic?] */
export type BnuWordTuple = [string, string] | [string, string, string]

export function lessonWords(
  grade: number,
  term: number,
  unit: number,
  lesson: number,
  unitTitle: string,
  words: BnuWordTuple[],
): BnuWordSeed[] {
  return words.map(([spelling, meaning, phonetic]) => ({
    grade,
    term,
    unit,
    lesson,
    unitTitle,
    spelling,
    meaning,
    phonetic: phonetic ?? null,
  }))
}

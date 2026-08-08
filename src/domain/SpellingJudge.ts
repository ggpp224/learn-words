export type JudgeResult = 'correct' | 'incorrect'

export const SpellingJudge = {
  compare(expected: string, actual: string): JudgeResult {
    const normalizedExpected = expected.trim().toLowerCase()
    const normalizedActual = actual.trim().toLowerCase()
    if (normalizedExpected.length === 0) {
      return 'incorrect'
    }
    return normalizedExpected === normalizedActual ? 'correct' : 'incorrect'
  },
}

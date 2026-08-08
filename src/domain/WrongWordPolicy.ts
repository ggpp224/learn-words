export interface WrongWordState {
  wordId: number
  wrongCount: number
  lastWrongAt: number
  /** What the learner typed; null means "不会" / no typed answer. */
  lastWrongInput: string | null
}

export const WrongWordPolicy = {
  recordMistake(
    existing: WrongWordState | null,
    wordId: number,
    at: number,
    wrongInput: string | null = null,
  ): WrongWordState {
    const normalizedInput =
      wrongInput === null ? null : wrongInput.replace(/\s+/g, ' ').trim()

    if (!existing || existing.wordId !== wordId) {
      return {
        wordId,
        wrongCount: 1,
        lastWrongAt: at,
        lastWrongInput: normalizedInput,
      }
    }
    return {
      wordId,
      wrongCount: existing.wrongCount + 1,
      lastWrongAt: at,
      lastWrongInput: normalizedInput,
    }
  },
}

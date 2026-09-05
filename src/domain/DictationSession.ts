import { SpellingJudge, type JudgeResult } from './SpellingJudge'

export type SessionPhase =
  | 'idle'
  | 'speaking'
  | 'awaitingAnswer'
  | 'judging'

export interface SessionWord {
  id: number
  spelling: string
  phonetic: string | null
  meaning: string
}

export interface DictationSessionState {
  phase: SessionPhase
  queue: SessionWord[]
  currentIndex: number
  current: SessionWord | null
  lastResult: JudgeResult | null
  completedCount: number
  correctCount: number
  incorrectCount: number
  finished: boolean
}

export type SessionEvent =
  | { type: 'start'; words: SessionWord[] }
  | { type: 'ttsFinished' }
  | { type: 'submit'; answer: string }
  | { type: 'skipByVoice' }
  | { type: 'goPrevious' }
  | { type: 'markUnknown' }
  | { type: 'advanceAfterJudge' }
  | { type: 'stop' }

function pickCurrent(
  queue: SessionWord[],
  index: number,
): SessionWord | null {
  if (index < 0 || index >= queue.length) {
    return null
  }
  return queue[index] ?? null
}

function createIdleState(): DictationSessionState {
  return {
    phase: 'idle',
    queue: [],
    currentIndex: -1,
    current: null,
    lastResult: null,
    completedCount: 0,
    correctCount: 0,
    incorrectCount: 0,
    finished: false,
  }
}

function startSpeaking(
  queue: SessionWord[],
  index: number,
  stats: Pick<
    DictationSessionState,
    'completedCount' | 'correctCount' | 'incorrectCount'
  >,
): DictationSessionState {
  const current = pickCurrent(queue, index)
  if (!current) {
    return {
      ...createIdleState(),
      completedCount: stats.completedCount,
      correctCount: stats.correctCount,
      incorrectCount: stats.incorrectCount,
      finished: true,
    }
  }
  return {
    phase: 'speaking',
    queue,
    currentIndex: index,
    current,
    lastResult: null,
    completedCount: stats.completedCount,
    correctCount: stats.correctCount,
    incorrectCount: stats.incorrectCount,
    finished: false,
  }
}

export const DictationSession = {
  createInitialState: createIdleState,

  reduce(
    state: DictationSessionState,
    event: SessionEvent,
  ): DictationSessionState {
    switch (event.type) {
      case 'start': {
        if (event.words.length === 0) {
          return {
            ...createIdleState(),
            finished: true,
          }
        }
        return startSpeaking(event.words, 0, {
          completedCount: 0,
          correctCount: 0,
          incorrectCount: 0,
        })
      }
      case 'ttsFinished': {
        if (state.phase !== 'speaking' || !state.current) {
          return state
        }
        return {
          ...state,
          phase: 'awaitingAnswer',
        }
      }
      case 'submit': {
        if (state.phase !== 'awaitingAnswer' || !state.current) {
          return state
        }
        const result = SpellingJudge.compare(
          state.current.spelling,
          event.answer,
        )
        return {
          ...state,
          phase: 'judging',
          lastResult: result,
          completedCount: state.completedCount + 1,
          correctCount:
            result === 'correct' ? state.correctCount + 1 : state.correctCount,
          incorrectCount:
            result === 'incorrect'
              ? state.incorrectCount + 1
              : state.incorrectCount,
        }
      }
      case 'skipByVoice': {
        if (
          state.phase !== 'awaitingAnswer' &&
          state.phase !== 'speaking' &&
          state.phase !== 'judging'
        ) {
          return state
        }
        if (!state.current) {
          return state
        }
        return startSpeaking(state.queue, state.currentIndex + 1, {
          completedCount: state.completedCount,
          correctCount: state.correctCount,
          incorrectCount: state.incorrectCount,
        })
      }
      case 'goPrevious': {
        if (
          state.phase !== 'awaitingAnswer' &&
          state.phase !== 'speaking' &&
          state.phase !== 'judging'
        ) {
          return state
        }
        if (!state.current || state.currentIndex <= 0) {
          return state
        }
        return startSpeaking(state.queue, state.currentIndex - 1, {
          completedCount: state.completedCount,
          correctCount: state.correctCount,
          incorrectCount: state.incorrectCount,
        })
      }
      case 'markUnknown': {
        if (
          state.phase !== 'awaitingAnswer' &&
          state.phase !== 'speaking'
        ) {
          return state
        }
        if (!state.current) {
          return state
        }
        return {
          ...state,
          phase: 'judging',
          lastResult: 'incorrect',
          completedCount: state.completedCount + 1,
          incorrectCount: state.incorrectCount + 1,
        }
      }
      case 'advanceAfterJudge': {
        if (state.phase !== 'judging') {
          return state
        }
        return startSpeaking(state.queue, state.currentIndex + 1, {
          completedCount: state.completedCount,
          correctCount: state.correctCount,
          incorrectCount: state.incorrectCount,
        })
      }
      case 'stop': {
        return createIdleState()
      }
      default: {
        return state
      }
    }
  },
}

import { describe, expect, it } from 'vitest'
import { DictationSession } from '../DictationSession'

const words = [
  {
    id: 1,
    spelling: 'apple',
    phonetic: null,
    meaning: '苹果',
  },
  {
    id: 2,
    spelling: 'banana',
    phonetic: null,
    meaning: '香蕉',
  },
]

describe('DictationSession.flow', () => {
  it('starts in speaking phase with first word', () => {
    const state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words,
    })
    expect(state.phase).toBe('speaking')
    expect(state.current?.spelling).toBe('apple')
  })

  it('moves to awaitingAnswer after TTS finishes', () => {
    let state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words,
    })
    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    expect(state.phase).toBe('awaitingAnswer')
  })

  it('marks correct submission and waits for explicit advance', () => {
    let state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words,
    })
    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    state = DictationSession.reduce(state, {
      type: 'submit',
      answer: 'Apple',
    })
    expect(state.phase).toBe('judging')
    expect(state.lastResult).toBe('correct')
    expect(state.correctCount).toBe(1)
    expect(state.current?.spelling).toBe('apple')

    state = DictationSession.reduce(state, { type: 'skipByVoice' })
    expect(state.phase).toBe('speaking')
    expect(state.current?.spelling).toBe('banana')
  })

  it('marks incorrect submission without changing current word yet', () => {
    let state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words,
    })
    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    state = DictationSession.reduce(state, {
      type: 'submit',
      answer: 'apl',
    })
    expect(state.lastResult).toBe('incorrect')
    expect(state.incorrectCount).toBe(1)
    expect(state.current?.spelling).toBe('apple')
  })

  it('skips to next word on voice command without counting as incorrect', () => {
    let state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words,
    })
    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    state = DictationSession.reduce(state, { type: 'skipByVoice' })
    expect(state.phase).toBe('speaking')
    expect(state.current?.spelling).toBe('banana')
    expect(state.incorrectCount).toBe(0)
  })

  it('goes back to previous word without changing scores', () => {
    let state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words,
    })
    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    state = DictationSession.reduce(state, { type: 'skipByVoice' })
    expect(state.current?.spelling).toBe('banana')

    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    state = DictationSession.reduce(state, { type: 'goPrevious' })
    expect(state.phase).toBe('speaking')
    expect(state.current?.spelling).toBe('apple')
    expect(state.currentIndex).toBe(0)
    expect(state.incorrectCount).toBe(0)
  })

  it('ignores goPrevious on the first word', () => {
    let state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words,
    })
    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    const before = state
    state = DictationSession.reduce(state, { type: 'goPrevious' })
    expect(state).toEqual(before)
  })

  it('finishes when queue is exhausted', () => {
    let state = DictationSession.reduce(DictationSession.createInitialState(), {
      type: 'start',
      words: [words[0]!],
    })
    state = DictationSession.reduce(state, { type: 'ttsFinished' })
    state = DictationSession.reduce(state, { type: 'skipByVoice' })
    expect(state.finished).toBe(true)
    expect(state.phase).toBe('idle')
    expect(state.current).toBeNull()
  })
})

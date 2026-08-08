import { describe, expect, it } from 'vitest'
import { WrongWordPolicy } from '../WrongWordPolicy'

describe('WrongWordPolicy.recordMistake', () => {
  it('creates first mistake record with wrong input', () => {
    const result = WrongWordPolicy.recordMistake(null, 7, 1000, 'althogh')
    expect(result).toEqual({
      wordId: 7,
      wrongCount: 1,
      lastWrongAt: 1000,
      lastWrongInput: 'althogh',
    })
  })

  it('increments frequency and refreshes wrong input', () => {
    const existing = {
      wordId: 7,
      wrongCount: 2,
      lastWrongAt: 1000,
      lastWrongInput: 'angy',
    }
    const result = WrongWordPolicy.recordMistake(existing, 7, 2000, 'angery')
    expect(result).toEqual({
      wordId: 7,
      wrongCount: 3,
      lastWrongAt: 2000,
      lastWrongInput: 'angery',
    })
  })

  it('resets when recording a different word id', () => {
    const existing = {
      wordId: 7,
      wrongCount: 2,
      lastWrongAt: 1000,
      lastWrongInput: 'x',
    }
    const result = WrongWordPolicy.recordMistake(existing, 9, 3000, null)
    expect(result).toEqual({
      wordId: 9,
      wrongCount: 1,
      lastWrongAt: 3000,
      lastWrongInput: null,
    })
  })

  it('trims typed wrong input', () => {
    const result = WrongWordPolicy.recordMistake(null, 1, 1, '  foo  bar ')
    expect(result.lastWrongInput).toBe('foo bar')
  })
})

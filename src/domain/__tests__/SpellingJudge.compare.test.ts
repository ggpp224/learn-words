import { describe, expect, it } from 'vitest'
import { SpellingJudge } from '../SpellingJudge'

describe('SpellingJudge.compare', () => {
  it('accepts exact match', () => {
    expect(SpellingJudge.compare('apple', 'apple')).toBe('correct')
  })

  it('ignores case differences', () => {
    expect(SpellingJudge.compare('Apple', 'aPpLe')).toBe('correct')
  })

  it('ignores leading and trailing spaces', () => {
    expect(SpellingJudge.compare('  abandon  ', 'abandon')).toBe('correct')
    expect(SpellingJudge.compare('abandon', '  abandon  ')).toBe('correct')
  })

  it('rejects incorrect spelling', () => {
    expect(SpellingJudge.compare('ability', 'abilty')).toBe('incorrect')
  })

  it('rejects empty expected spelling', () => {
    expect(SpellingJudge.compare('   ', 'anything')).toBe('incorrect')
  })
})

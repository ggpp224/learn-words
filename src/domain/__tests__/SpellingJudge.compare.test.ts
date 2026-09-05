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

  it('accepts exact Chinese characters', () => {
    expect(SpellingJudge.compare('天', '天')).toBe('correct')
    expect(SpellingJudge.compare('江南', '江南')).toBe('correct')
  })

  it('ignores spaces around Chinese input', () => {
    expect(SpellingJudge.compare('  荷叶  ', '荷叶')).toBe('correct')
    expect(SpellingJudge.compare('荷叶', '  荷叶  ')).toBe('correct')
  })

  it('rejects incorrect Chinese characters', () => {
    expect(SpellingJudge.compare('天', '地')).toBe('incorrect')
    expect(SpellingJudge.compare('江南', '江北')).toBe('incorrect')
  })
})

import { describe, expect, it } from 'vitest'
import { scoreEnglishShadow } from '@/domain/EnglishShadowScorer'

describe('EnglishShadowScorer', () => {
  it('scores exact match as 100', () => {
    const result = scoreEnglishShadow(
      "Hello, I'm Julie Smith.",
      "Hello I'm Julie Smith",
    )
    expect(result.score).toBe(100)
    expect(result.missingTokens).toEqual([])
  })

  it('penalizes missing words', () => {
    const result = scoreEnglishShadow(
      "What's your name?",
      'What name',
    )
    expect(result.score).toBeLessThan(80)
    expect(result.missingTokens.length).toBeGreaterThan(0)
  })

  it('handles empty target', () => {
    expect(scoreEnglishShadow('', '').score).toBe(100)
    expect(scoreEnglishShadow('', 'hello').score).toBe(0)
  })
})

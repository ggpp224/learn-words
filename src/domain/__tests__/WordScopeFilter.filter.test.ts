import { describe, expect, it } from 'vitest'
import { WordScopeFilter } from '../WordScopeFilter'
import {
  BNU_PRIMARY_WORDS,
  BNU_WORDBOOK_NAME,
} from '../../../electron/db/bnu'

describe('WordScopeFilter.filter', () => {
  it('keeps all words when filter is empty', () => {
    expect(WordScopeFilter.filter(BNU_PRIMARY_WORDS, {}).length).toBe(
      BNU_PRIMARY_WORDS.length,
    )
  })

  it('filters grade 3 term 1 unit 1 lesson 1', () => {
    const words = WordScopeFilter.filter(BNU_PRIMARY_WORDS, {
      grade: 3,
      term: 1,
      unit: 1,
      lesson: 1,
    })
    expect(words.length).toBeGreaterThan(0)
    expect(
      words.every(
        (w) =>
          w.grade === 3 && w.term === 1 && w.unit === 1 && w.lesson === 1,
      ),
    ).toBe(true)
  })
})

describe('BNU primary wordbook data', () => {
  it('covers grades 3-6 and both terms', () => {
    expect(BNU_WORDBOOK_NAME).toContain('北师大')
    const grades = new Set(BNU_PRIMARY_WORDS.map((w) => w.grade))
    expect([...grades].sort()).toEqual([3, 4, 5, 6])
    const terms = new Set(BNU_PRIMARY_WORDS.map((w) => w.term))
    expect([...terms].sort()).toEqual([1, 2])
    expect(BNU_PRIMARY_WORDS.length).toBeGreaterThan(400)
  })

  it('has unique scope+spelling keys', () => {
    const keys = BNU_PRIMARY_WORDS.map(
      (w) =>
        `${w.grade}-${w.term}-${w.unit}-${w.lesson}-${w.spelling.toLowerCase()}`,
    )
    expect(new Set(keys).size).toBe(keys.length)
  })
})

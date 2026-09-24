import { describe, expect, it } from 'vitest'
import { toChinesePhonetic } from '@/domain/ChinesePhonetic'

describe('ChinesePhonetic', () => {
  it('converts Hanzi to spaced tone-mark pinyin', () => {
    expect(toChinesePhonetic('汉语')).toBe('hàn yǔ')
    expect(toChinesePhonetic('春')).toBe('chūn')
  })

  it('returns null for empty or non-Han input', () => {
    expect(toChinesePhonetic('')).toBeNull()
    expect(toChinesePhonetic('ABC')).toBeNull()
  })
})

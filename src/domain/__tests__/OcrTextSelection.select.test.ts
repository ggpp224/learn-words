import { describe, expect, it } from 'vitest'
import {
  extractSelectableChars,
  joinOcrFullText,
  sliceSelectableRange,
} from '@/domain/OcrTextSelection'

describe('OcrTextSelection', () => {
  it('extracts selectable CJK chars and drops punctuation', () => {
    expect(extractSelectableChars('测、试 验—能力！').join('')).toBe(
      '测试验能力',
    )
  })

  it('slices a contiguous selection as char/word', () => {
    const chars = extractSelectableChars('测试验证能力')
    expect(sliceSelectableRange(chars, 0, 1)).toEqual({
      spelling: '测试',
      entryKind: 'word',
    })
    expect(sliceSelectableRange(chars, 5, 5)).toEqual({
      spelling: '力',
      entryKind: 'char',
    })
  })

  it('joins OCR lines into full text', () => {
    expect(joinOcrFullText(['测试验证', '公共能力', 'hello'])).toBe(
      '测试验证\n公共能力',
    )
  })
})

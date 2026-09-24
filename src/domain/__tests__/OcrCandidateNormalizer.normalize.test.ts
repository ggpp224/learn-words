import { describe, expect, it } from 'vitest'
import {
  inferEntryKind,
  normalizeOcrCandidates,
} from '@/domain/OcrCandidateNormalizer'

describe('OcrCandidateNormalizer', () => {
  it('strips punctuation noise and keeps CJK text', () => {
    const result = normalizeOcrCandidates([
      { spelling: '  倦。', markType: 'circle', confidence: 0.9 },
      { spelling: '疲倦！', markType: 'underline', confidence: 0.8 },
    ])
    expect(result.map((r) => r.spelling)).toEqual(['倦', '疲倦'])
  })

  it('infers char vs word by length', () => {
    expect(inferEntryKind('倦')).toBe('char')
    expect(inferEntryKind('疲倦')).toBe('word')
  })

  it('dedupes by spelling keeping higher confidence', () => {
    const result = normalizeOcrCandidates([
      { spelling: '春', markType: 'circle', confidence: 0.4 },
      { spelling: '春', markType: 'underline', confidence: 0.95 },
    ])
    expect(result).toHaveLength(1)
    expect(result[0]?.confidence).toBe(0.95)
    expect(result[0]?.markType).toBe('underline')
  })

  it('drops empty and non-CJK noise', () => {
    const result = normalizeOcrCandidates([
      { spelling: '   ', markType: 'circle' },
      { spelling: 'ABC', markType: 'circle' },
      { spelling: '天', markType: 'circle', confidence: 0.7 },
    ])
    expect(result.map((r) => r.spelling)).toEqual(['天'])
    expect(result[0]?.entryKind).toBe('char')
  })
})

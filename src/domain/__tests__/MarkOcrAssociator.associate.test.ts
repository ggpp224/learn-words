import { describe, expect, it } from 'vitest'
import {
  associateMarksWithOcrLines,
  collectCharsForMark,
  splitLineIntoCharBoxes,
} from '@/domain/MarkOcrAssociator'
import type { DetectedMark } from '@/domain/RedMarkDetector'

describe('MarkOcrAssociator', () => {
  it('splits line box into per-char boxes', () => {
    const chars = splitLineIntoCharBoxes('测试物业', {
      x: 0,
      y: 10,
      width: 400,
      height: 40,
    })
    expect(chars).toHaveLength(4)
    expect(chars[0]?.char).toBe('测')
    expect(chars[0]?.box.width).toBe(100)
    expect(chars[2]?.box.x).toBe(200)
  })

  it('picks contiguous chars around mark center', () => {
    const lineBox = { x: 0, y: 20, width: 800, height: 40 }
    const text = '测试验证物业财—系统前端公共能力'
    const chars = splitLineIntoCharBoxes(text, lineBox)
    const charW = lineBox.width / [...text].length

    const circle: DetectedMark = {
      markType: 'circle',
      crop: { x: 0, y: 10, width: 2 * charW, height: 50 },
      markBounds: { x: 0, y: 10, width: 2 * charW, height: 50 },
    }
    expect(collectCharsForMark(circle, chars)).toBe('测试')

    const underline: DetectedMark = {
      markType: 'underline',
      crop: { x: 14 * charW, y: 10, width: 2 * charW, height: 55 },
      markBounds: {
        x: 14 * charW,
        y: 58,
        width: 2 * charW,
        height: 6,
      },
    }
    expect(collectCharsForMark(underline, chars)).toBe('能力')
  })

  it('extracts circled and underlined words from a line', () => {
    const lineBox = { x: 0, y: 20, width: 800, height: 40 }
    const text = '测试验证物业财—系统前端公共能力'
    const charW = lineBox.width / [...text].length

    const marks: DetectedMark[] = [
      {
        markType: 'circle',
        crop: { x: 0, y: 15, width: 2 * charW, height: 50 },
        markBounds: { x: 0, y: 10, width: 2 * charW, height: 60 },
      },
      {
        markType: 'underline',
        crop: { x: 14 * charW, y: 10, width: 2 * charW, height: 55 },
        markBounds: {
          x: 14 * charW,
          y: 58,
          width: 2 * charW,
          height: 6,
        },
      },
    ]

    const result = associateMarksWithOcrLines(marks, [
      { text, confidence: 0.9, box: lineBox },
    ])
    const spellings = result.map((r) => r.spelling)
    expect(spellings).toEqual(['测试', '能力'])
  })
})

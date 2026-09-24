import { describe, expect, it } from 'vitest'
import { parseOllamaVlResponse } from '@/domain/OllamaVlResponseParser'

describe('OllamaVlResponseParser', () => {
  it('parses plain JSON', () => {
    const result = parseOllamaVlResponse(
      JSON.stringify({
        fullText: '测试验证\n公共能力',
        markedWords: ['测试', '能力'],
      }),
    )
    expect(result.fullText).toBe('测试验证\n公共能力')
    expect(result.markedWords).toEqual(['测试', '能力'])
  })

  it('parses fenced JSON and drops non-CJK marks', () => {
    const result = parseOllamaVlResponse(`\`\`\`json
{"fullText":"春天来了","markedWords":["春","ABC"," 力 "]}
\`\`\``)
    expect(result.fullText).toBe('春天来了')
    expect(result.markedWords).toEqual(['春', '力'])
  })

  it('falls back to raw text when JSON missing', () => {
    const result = parseOllamaVlResponse('整页都是汉字内容')
    expect(result.fullText).toBe('整页都是汉字内容')
    expect(result.markedWords).toEqual([])
  })

  it('falls back when JSON is invalid', () => {
    const result = parseOllamaVlResponse('{fullText: broken')
    expect(result.fullText).toContain('fullText')
    expect(result.markedWords).toEqual([])
  })

  it('drops whole-line marked dumps longer than short vocab', () => {
    const result = parseOllamaVlResponse(
      JSON.stringify({
        fullText: '好业财散件发货-前端套子件结构\n公共能力。用户故事。',
        markedWords: [
          '好业财散件发货前端套子件结构',
          '公共能力用户故事',
          '好业财',
          '前端',
          '结构',
          '公共',
        ],
      }),
    )
    expect(result.markedWords).toEqual(['好业财', '前端', '结构', '公共'])
  })

  it('keeps short marked words even when they match a short line', () => {
    const result = parseOllamaVlResponse(
      JSON.stringify({
        fullText: '春天\n能力',
        markedWords: ['春天', '能力'],
      }),
    )
    expect(result.markedWords).toEqual(['春天', '能力'])
  })
})

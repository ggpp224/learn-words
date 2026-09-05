import { describe, expect, it } from 'vitest'
import {
  normalizeSpeakContentScope,
  planDictationSpeech,
} from '../SpeakContentScope'

describe('SpeakContentScope.plan', () => {
  it('plans English then labeled Chinese gloss for en subject with enAndZh', () => {
    expect(
      planDictationSpeech({
        subject: 'en',
        spelling: 'I',
        meaning: '我',
        scope: 'enAndZh',
      }),
    ).toEqual([
      { text: 'I', lang: 'en-US' },
      { text: '它的意思是我', lang: 'zh-CN', keepPunctuation: true },
    ])
  })

  it('plans English only or labeled Chinese only for en subject', () => {
    expect(
      planDictationSpeech({
        subject: 'en',
        spelling: 'apple',
        meaning: '苹果',
        scope: 'en',
      }),
    ).toEqual([{ text: 'apple', lang: 'en-US' }])

    expect(
      planDictationSpeech({
        subject: 'en',
        spelling: 'apple',
        meaning: '苹果',
        scope: 'zh',
      }),
    ).toEqual([
      { text: '它的意思是苹果', lang: 'zh-CN', keepPunctuation: true },
    ])
  })

  it('plans 生词 tip then 它的意思是… for zh subject', () => {
    expect(
      planDictationSpeech({
        subject: 'zh',
        spelling: '疏',
        meaning: '稀疏',
        scope: 'zh',
      }),
    ).toEqual([
      { text: '稀疏的疏', lang: 'zh-CN', keepPunctuation: true },
      { text: '它的意思是稀疏', lang: 'zh-CN', keepPunctuation: true },
    ])

    expect(
      planDictationSpeech({
        subject: 'zh',
        spelling: '倦',
        meaning: '疲乏',
        scope: 'enAndZh',
      }),
    ).toEqual([
      { text: '倦', lang: 'zh-CN', keepPunctuation: true },
      { text: '它的意思是疲乏', lang: 'zh-CN', keepPunctuation: true },
    ])
  })

  it('returns empty when zh subject asks for English only', () => {
    expect(
      planDictationSpeech({
        subject: 'zh',
        spelling: '篱',
        meaning: '篱笆',
        scope: 'en',
      }),
    ).toEqual([])
  })

  it('normalizes unknown scope to enAndZh', () => {
    expect(normalizeSpeakContentScope('nope')).toBe('enAndZh')
    expect(normalizeSpeakContentScope('en')).toBe('en')
  })
})

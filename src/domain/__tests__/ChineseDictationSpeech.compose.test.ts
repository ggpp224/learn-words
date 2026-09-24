import { describe, expect, it } from 'vitest'
import {
  composeChineseDictationSpeech,
  composeChineseMeaningSpeech,
} from '../ChineseDictationSpeech'

describe('composeChineseDictationSpeech', () => {
  it('uses classroom 组词 pattern when meaning contains the character', () => {
    expect(composeChineseDictationSpeech('篱', '篱笆')).toBe('篱笆的篱')
    expect(composeChineseDictationSpeech('天', '天空')).toBe('天空的天')
    expect(composeChineseDictationSpeech('玲', '玲玲')).toBe('玲玲的玲')
  })

  it('speaks spelling alone when gloss is a definition', () => {
    expect(composeChineseDictationSpeech('你', '第二人称')).toBe('你')
    expect(composeChineseDictationSpeech('倦', '疲乏')).toBe('倦')
    expect(composeChineseDictationSpeech('疲倦', '疲乏；劳累')).toBe('疲倦')
  })

  it('speaks spelling alone when meaning is missing or identical', () => {
    expect(composeChineseDictationSpeech('尔', '尔')).toBe('尔')
    expect(composeChineseDictationSpeech('泊', null)).toBe('泊')
    expect(composeChineseDictationSpeech('泊', '  ')).toBe('泊')
  })
})

describe('composeChineseMeaningSpeech', () => {
  it('prefixes gloss with 它的意思是', () => {
    expect(composeChineseMeaningSpeech('稀疏')).toBe('它的意思是稀疏')
    expect(composeChineseMeaningSpeech('疲乏；劳累')).toBe('它的意思是疲乏；劳累')
    expect(composeChineseMeaningSpeech('它的意思是已有')).toBe('它的意思是已有')
    expect(composeChineseMeaningSpeech('释义是旧前缀')).toBe('它的意思是旧前缀')
    expect(composeChineseMeaningSpeech('  ')).toBe('')
  })

  it('skips placeholder meanings', () => {
    expect(composeChineseMeaningSpeech('（自定义）')).toBe('')
    expect(composeChineseMeaningSpeech('（待补充释义）')).toBe('')
  })
})

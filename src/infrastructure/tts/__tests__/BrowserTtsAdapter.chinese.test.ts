import { describe, expect, it } from 'vitest'
import {
  chineseSpeechRate,
  isMandarinMainlandVoice,
  pickVoiceWithPrefs,
  prepareChineseSpeechText,
} from '../BrowserTtsAdapter'

describe('BrowserTtsAdapter Chinese voice selection', () => {
  it('rejects Cantonese voices as mainland Mandarin', () => {
    expect(
      isMandarinMainlandVoice({ lang: 'zh-HK', name: 'Sin-Ji' }),
    ).toBe(false)
    expect(
      isMandarinMainlandVoice({ lang: 'zh-CN', name: 'Ting-Ting' }),
    ).toBe(true)
  })

  it('prefers Ting-Ting / zh-CN over Sin-Ji', () => {
    const picked = pickVoiceWithPrefs(
      [
        { lang: 'zh-HK', name: 'Sin-Ji', localService: true, voiceURI: 'a' },
        { lang: 'zh-CN', name: 'Ting-Ting', localService: true, voiceURI: 'b' },
        { lang: 'zh-TW', name: 'Mei-Jia', localService: true, voiceURI: 'c' },
      ],
      'zh-CN',
      {},
    )
    expect(picked?.name).toBe('Ting-Ting')
  })

  it('resolves Ting-Ting alias to 婷婷', () => {
    const picked = pickVoiceWithPrefs(
      [
        { lang: 'zh-CN', name: 'Li-Mu', voiceURI: 'limu' },
        { lang: 'zh-CN', name: '婷婷', voiceURI: 'ting' },
      ],
      'zh-CN',
      { voiceName: 'Ting-Ting' },
    )
    expect(picked?.name).toBe('婷婷')
  })

  it('honors explicit voiceURI', () => {
    const voices = [
      { lang: 'zh-CN', name: 'Ting-Ting', voiceURI: 'ting' },
      { lang: 'zh-CN', name: 'Li-Mu', voiceURI: 'limu' },
    ]
    expect(
      pickVoiceWithPrefs(voices, 'zh-CN', {
        voiceURI: 'limu',
      })?.name,
    ).toBe('Li-Mu')
  })
})

describe('BrowserTtsAdapter Chinese speech pacing', () => {
  it('uses slightly slowed rates for Hanzi dictation', () => {
    expect(chineseSpeechRate('天')).toBe(0.84)
    expect(chineseSpeechRate('江南')).toBe(0.84)
    expect(chineseSpeechRate('篱笆的篱')).toBe(0.88)
    expect(chineseSpeechRate('吃水不忘挖井人')).toBe(0.9)
  })

  it('speaks continuous Hanzi and never Latin/pinyin', () => {
    expect(prepareChineseSpeechText('天')).toBe('天')
    expect(prepareChineseSpeechText('江南')).toBe('江南')
    expect(prepareChineseSpeechText('疲倦')).toBe('疲倦')
    expect(prepareChineseSpeechText('juàn')).toBe('')
    expect(prepareChineseSpeechText('pí juàn')).toBe('')
    expect(prepareChineseSpeechText('倦 juàn')).toBe('倦')
  })

  it('keeps Chinese punctuation when reading meanings', () => {
    expect(
      prepareChineseSpeechText('疲乏；劳累', { keepPunctuation: true }),
    ).toBe('疲乏；劳累')
  })
})

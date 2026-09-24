import { describe, expect, it } from 'vitest'
import {
  enrichChineseImportEntry,
  isPlaceholderMeaning,
} from '@/domain/ChineseImportEnricher'

describe('ChineseImportEnricher', () => {
  it('fills phonetic from spelling when missing', () => {
    const result = enrichChineseImportEntry({ spelling: '春天' })
    expect(result.phonetic).toBe('chūn tiān')
    expect(result.entryKind).toBe('word')
    expect(isPlaceholderMeaning(result.meaning)).toBe(true)
  })

  it('prefers reference meaning and keeps provided phonetic', () => {
    const result = enrichChineseImportEntry(
      { spelling: '篱', phonetic: null, meaning: '（自定义）', entryKind: 'char' },
      { phonetic: 'lí', meaning: '篱笆' },
    )
    expect(result.phonetic).toBe('lí')
    expect(result.meaning).toBe('篱笆')
    expect(result.entryKind).toBe('char')
  })

  it('keeps explicit non-placeholder meaning', () => {
    const result = enrichChineseImportEntry(
      { spelling: '前端', meaning: '面向用户的界面层', phonetic: 'qián duān' },
      { meaning: '不正确的覆盖' },
    )
    expect(result.meaning).toBe('面向用户的界面层')
    expect(result.phonetic).toBe('qián duān')
  })
})

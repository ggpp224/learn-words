import { describe, expect, it } from 'vitest'
import { normalizeKwsKeyword } from '../LocalKwsRecognizerAdapter'
import { VoiceCommandParser } from '@/domain/VoiceCommandParser'

describe('LocalKwsRecognizerAdapter.normalize', () => {
  it('accepts exact 好了 for parser', () => {
    expect(VoiceCommandParser.parse('好了')).toBe('next')
    expect(normalizeKwsKeyword('好了')).toBe('好了')
  })

  it('accepts exact 下一个 for parser', () => {
    expect(VoiceCommandParser.parse('下一个')).toBe('next')
    expect(normalizeKwsKeyword('下一个')).toBe('下一个')
  })

  it('accepts replay labels', () => {
    expect(VoiceCommandParser.parse('重读')).toBe('replay')
    expect(normalizeKwsKeyword('重读')).toBe('重读')
    expect(normalizeKwsKeyword('repeat')).toBe('repeat')
  })

  it('rejects non-command labels', () => {
    expect(normalizeKwsKeyword('你好')).toBe('')
    expect(normalizeKwsKeyword('嗯好了继续')).toBe('')
    expect(VoiceCommandParser.parse('申请应用')).toBeNull()
  })
})

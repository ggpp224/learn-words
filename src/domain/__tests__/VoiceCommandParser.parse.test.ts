import { describe, expect, it } from 'vitest'
import { VoiceCommandParser } from '../VoiceCommandParser'

describe('VoiceCommandParser.parse', () => {
  it('detects exact 好了', () => {
    expect(VoiceCommandParser.parse('好了')).toBe('next')
  })

  it('detects exact 下一个', () => {
    expect(VoiceCommandParser.parse('下一个')).toBe('next')
  })

  it('detects previous commands before next fuzzy', () => {
    expect(VoiceCommandParser.parse('上一个')).toBe('previous')
    expect(VoiceCommandParser.parse('上个')).toBe('previous')
    expect(VoiceCommandParser.parse('上一词')).toBe('previous')
    expect(VoiceCommandParser.parse('上一题')).toBe('previous')
    expect(VoiceCommandParser.parse('啊上一个')).toBe('previous')
    expect(VoiceCommandParser.parse('商一个')).toBe('previous')
  })

  it('detects replay commands', () => {
    expect(VoiceCommandParser.parse('重读')).toBe('replay')
    expect(VoiceCommandParser.parse('重新读')).toBe('replay')
    expect(VoiceCommandParser.parse('再读一遍')).toBe('replay')
    expect(VoiceCommandParser.parse('repeat')).toBe('replay')
    expect(VoiceCommandParser.parse('Repeat')).toBe('replay')
    expect(VoiceCommandParser.parse('repeat。')).toBe('replay')
    expect(VoiceCommandParser.parse('再读一次')).toBe('replay')
  })

  it('corrects common ASR near-misses for commands', () => {
    expect(VoiceCommandParser.parse('好啦')).toBe('next')
    expect(VoiceCommandParser.parse('好的')).toBe('next')
    expect(VoiceCommandParser.parse('那一个')).toBe('next')
    expect(VoiceCommandParser.parse('吓一个')).toBe('next')
    expect(VoiceCommandParser.parse('下个')).toBe('next')
    expect(VoiceCommandParser.parse('啊下一个')).toBe('next')
  })

  it('rejects noisy or unrelated speech', () => {
    expect(VoiceCommandParser.parse('嗯好了继续')).toBeNull()
    expect(VoiceCommandParser.parse('请读下一个单词')).toBeNull()
    expect(VoiceCommandParser.parse('这个单词好难')).toBeNull()
    expect(VoiceCommandParser.parse('这是什么吗')).toBeNull()
    expect(VoiceCommandParser.parse('')).toBeNull()
    expect(VoiceCommandParser.parse('跳过')).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import {
  normalizeEnLineBBox,
  parseEnDialogueScript,
} from '@/domain/EnDialogueScriptParser'

describe('EnDialogueScriptParser', () => {
  it('parses plain dialogue JSON', () => {
    const result = parseEnDialogueScript(
      JSON.stringify({
        title: 'Lesson 1 Two families',
        lines: [
          { role: 'Julie', text: "Hello, I'm Julie Smith." },
          { role: 'Chen Hua', text: "Hi, Julie. Nice to meet you!" },
        ],
      }),
    )
    expect(result.title).toBe('Lesson 1 Two families')
    expect(result.lines).toHaveLength(2)
    expect(result.lines[0]).toEqual({
      role: 'Julie',
      text: "Hello, I'm Julie Smith.",
      lineKind: 'dialogue',
    })
  })

  it('parses fenced JSON and narration roles', () => {
    const result = parseEnDialogueScript(`\`\`\`json
{"title":"Unit 1","lines":[{"role":"Narrator","text":"Listen and read."},{"speaker":"Max","line":"My name's Max."}]}
\`\`\``)
    expect(result.title).toBe('Unit 1')
    expect(result.lines[0]?.lineKind).toBe('narration')
    expect(result.lines[1]).toMatchObject({
      role: 'Max',
      text: "My name's Max.",
      lineKind: 'dialogue',
    })
  })

  it('parses bbox and pageSeq then clamps out-of-range values', () => {
    const result = parseEnDialogueScript(
      JSON.stringify({
        title: 'Lesson 2',
        lines: [
          {
            role: 'Julie',
            text: 'Hello!',
            bbox: { x: -0.1, y: 0.2, w: 1.5, h: 0.1 },
            pageSeq: 1,
          },
          {
            role: 'Max',
            text: 'Hi!',
            box: { x: 0.2, y: 0.5, width: 0.3, height: 0.08 },
          },
        ],
      }),
    )
    expect(result.lines[0]).toMatchObject({
      role: 'Julie',
      pageSeq: 1,
      bbox: { x: 0, y: 0.2, w: 1, h: 0.1 },
    })
    expect(result.lines[1]?.bbox).toEqual({
      x: 0.2,
      y: 0.5,
      w: 0.3,
      h: 0.08,
    })
  })

  it('drops unusable bbox', () => {
    expect(normalizeEnLineBBox({ x: 0.1, y: 0.1, w: 0, h: 0.2 })).toBeNull()
    expect(normalizeEnLineBBox('nope')).toBeNull()
  })

  it('returns empty lines when JSON missing', () => {
    const result = parseEnDialogueScript('not json at all')
    expect(result.lines).toEqual([])
  })

  it('returns empty lines when JSON invalid', () => {
    const result = parseEnDialogueScript('{title: broken')
    expect(result.lines).toEqual([])
  })
})

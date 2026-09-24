import { describe, expect, it } from 'vitest'
import {
  listDialogueRoles,
  ScriptedDialogueSession,
} from '@/domain/ScriptedDialogueSession'

describe('ScriptedDialogueSession', () => {
  const lines = [
    { id: 1, role: 'Julie', text: 'Hello!', lineKind: 'dialogue' as const },
    { id: 2, role: 'Max', text: "I'm Max.", lineKind: 'dialogue' as const },
    {
      id: 3,
      role: 'Narrator',
      text: 'Find out.',
      lineKind: 'narration' as const,
    },
  ]

  it('lists unique dialogue roles', () => {
    expect(listDialogueRoles(lines)).toEqual(['Julie', 'Max'])
  })

  it('alternates partner and user phases by role', () => {
    const session = new ScriptedDialogueSession()
    let state = session.start(lines, 'Max')
    expect(state.phase).toBe('partner')
    expect(session.currentLine()?.role).toBe('Julie')

    state = session.advance()
    expect(state.phase).toBe('user')
    expect(session.currentLine()?.role).toBe('Max')

    state = session.advance()
    expect(state.phase).toBe('partner')
    expect(session.currentLine()?.lineKind).toBe('narration')

    state = session.advance()
    expect(state.phase).toBe('done')
  })
})

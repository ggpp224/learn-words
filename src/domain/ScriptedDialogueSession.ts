export interface ScriptLine {
  id: number | string
  role: string
  text: string
  lineKind: 'dialogue' | 'narration'
}

export type DialogueTurnPhase = 'idle' | 'partner' | 'user' | 'done'

export interface ScriptedDialogueState {
  lines: ScriptLine[]
  userRole: string
  index: number
  phase: DialogueTurnPhase
}

/**
 * Scripted (non-LLM) dialogue turn machine.
 * Partner lines are spoken by TTS; user lines wait for ASR completion / skip.
 */
export class ScriptedDialogueSession {
  private lines: ScriptLine[] = []
  private userRole = ''
  private index = 0
  private phase: DialogueTurnPhase = 'idle'

  start(lines: ScriptLine[], userRole: string): ScriptedDialogueState {
    this.lines = lines.slice()
    this.userRole = userRole.trim()
    this.index = 0
    this.phase = this.lines.length === 0 ? 'done' : this.phaseForCurrent()
    return this.snapshot()
  }

  get state(): ScriptedDialogueState {
    return this.snapshot()
  }

  currentLine(): ScriptLine | null {
    return this.lines[this.index] ?? null
  }

  /** Advance after partner TTS finishes or user completes/skips their line. */
  advance(): ScriptedDialogueState {
    if (this.phase === 'done') {
      return this.snapshot()
    }
    this.index += 1
    if (this.index >= this.lines.length) {
      this.phase = 'done'
      return this.snapshot()
    }
    this.phase = this.phaseForCurrent()
    return this.snapshot()
  }

  private phaseForCurrent(): DialogueTurnPhase {
    const line = this.lines[this.index]
    if (!line) {
      return 'done'
    }
    if (line.lineKind === 'narration') {
      return 'partner'
    }
    const isUser =
      this.userRole.length > 0 &&
      line.role.toLowerCase() === this.userRole.toLowerCase()
    return isUser ? 'user' : 'partner'
  }

  private snapshot(): ScriptedDialogueState {
    return {
      lines: this.lines.slice(),
      userRole: this.userRole,
      index: this.index,
      phase: this.phase,
    }
  }
}

/** Unique dialogue roles from a script (excludes narration-only labels). */
export function listDialogueRoles(lines: ScriptLine[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of lines) {
    if (line.lineKind === 'narration') {
      continue
    }
    const key = line.role.trim()
    if (!key) {
      continue
    }
    const lower = key.toLowerCase()
    if (seen.has(lower)) {
      continue
    }
    seen.add(lower)
    out.push(key)
  }
  return out
}

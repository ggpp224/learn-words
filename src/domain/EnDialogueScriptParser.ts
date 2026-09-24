export type EnLineKind = 'dialogue' | 'narration'

/** Normalized bbox relative to the lesson page image (0–1). */
export interface EnLineBBox {
  x: number
  y: number
  w: number
  h: number
}

export interface EnScriptLineDraft {
  role: string
  text: string
  lineKind: EnLineKind
  /** 0-based index into the lesson's page list. */
  pageSeq?: number | null
  bbox?: EnLineBBox | null
}

export interface EnDialogueScriptDraft {
  title: string
  lines: EnScriptLineDraft[]
}

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  if (fenced?.[1]) {
    return fenced[1].trim()
  }
  return trimmed
}

function extractJsonObject(raw: string): string | null {
  const text = stripCodeFence(raw)
  if (text.startsWith('{') && text.endsWith('}')) {
    return text
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) {
    return text.slice(start, end + 1)
  }
  return null
}

function normalizeRole(role: unknown): string {
  const value = String(role ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return value || 'Narrator'
}

function normalizeText(text: unknown): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

function inferLineKind(role: string, explicit?: unknown): EnLineKind {
  const kind = String(explicit ?? '')
    .trim()
    .toLowerCase()
  if (kind === 'narration' || kind === 'narrative') {
    return 'narration'
  }
  if (kind === 'dialogue') {
    return 'dialogue'
  }
  const lower = role.toLowerCase()
  if (
    lower === 'narrator' ||
    lower === '旁白' ||
    lower === 'stage' ||
    lower === 'direction'
  ) {
    return 'narration'
  }
  return 'dialogue'
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }
  if (value < 0) {
    return 0
  }
  if (value > 1) {
    return 1
  }
  return value
}

function round01(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Parse and clamp a VL bbox into normalized {x,y,w,h}. Returns null if unusable.
 */
export function normalizeEnLineBBox(raw: unknown): EnLineBBox | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const row = raw as Record<string, unknown>
  const x = Number(row.x ?? row.left)
  const y = Number(row.y ?? row.top)
  const w = Number(row.w ?? row.width)
  const h = Number(row.h ?? row.height)
  if (![x, y, w, h].every((n) => Number.isFinite(n))) {
    return null
  }
  if (w <= 0 || h <= 0) {
    return null
  }
  const nx = round01(clamp01(x))
  const ny = round01(clamp01(y))
  const right = round01(clamp01(x + w))
  const bottom = round01(clamp01(y + h))
  const nw = round01(right - nx)
  const nh = round01(bottom - ny)
  if (nw <= 0 || nh <= 0) {
    return null
  }
  return { x: nx, y: ny, w: nw, h: nh }
}

function normalizePageSeq(raw: unknown): number | null {
  if (raw == null || raw === '') {
    return null
  }
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) {
    return null
  }
  return Math.floor(n)
}

/**
 * Parse VL model output into an English dialogue script draft.
 */
export function parseEnDialogueScript(raw: string): EnDialogueScriptDraft {
  const content = String(raw ?? '').trim()
  if (!content) {
    return { title: 'Untitled lesson', lines: [] }
  }

  const jsonText = extractJsonObject(content)
  if (!jsonText) {
    return { title: 'Untitled lesson', lines: [] }
  }

  try {
    const parsed = JSON.parse(jsonText) as {
      title?: unknown
      lines?: unknown
      dialogue?: unknown
    }
    const title =
      String(parsed.title ?? '')
        .replace(/\s+/g, ' ')
        .trim() || 'Untitled lesson'
    const source = Array.isArray(parsed.lines)
      ? parsed.lines
      : Array.isArray(parsed.dialogue)
        ? parsed.dialogue
        : []
    const lines: EnScriptLineDraft[] = []
    for (const item of source) {
      if (!item || typeof item !== 'object') {
        continue
      }
      const row = item as {
        role?: unknown
        speaker?: unknown
        text?: unknown
        line?: unknown
        lineKind?: unknown
        kind?: unknown
        pageSeq?: unknown
        page?: unknown
        pageIndex?: unknown
        bbox?: unknown
        box?: unknown
      }
      const role = normalizeRole(row.role ?? row.speaker)
      const text = normalizeText(row.text ?? row.line)
      if (!text) {
        continue
      }
      const pageSeq = normalizePageSeq(
        row.pageSeq ?? row.pageIndex ?? row.page,
      )
      const bbox = normalizeEnLineBBox(row.bbox ?? row.box)
      lines.push({
        role,
        text,
        lineKind: inferLineKind(role, row.lineKind ?? row.kind),
        ...(pageSeq != null ? { pageSeq } : {}),
        ...(bbox ? { bbox } : {}),
      })
    }
    return { title, lines }
  } catch {
    return { title: 'Untitled lesson', lines: [] }
  }
}

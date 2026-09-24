import type { EntryKind } from '../shared/ipc'

export type MarkType = 'circle' | 'underline' | 'manual'

export interface RawOcrCandidate {
  spelling: string
  confidence?: number
  markType: MarkType
  bbox?: { x: number; y: number; width: number; height: number }
}

export interface NormalizedOcrCandidate {
  spelling: string
  entryKind: EntryKind
  confidence: number
  markType: MarkType
  bbox?: { x: number; y: number; width: number; height: number }
}

const NOISE_PUNCT = /[\s\u3000，。、；：！？“”‘’（）()【】\[\]《》<>·…\-—_.,;:!?'"/\\|+*=~`@#$%^&]+/g

/** Keep CJK ideographs and basic alphanumerics used in mixed entries. */
function stripNoise(raw: string): string {
  return raw.replace(NOISE_PUNCT, '').trim()
}

export function inferEntryKind(spelling: string): EntryKind {
  const chars = [...spelling]
  return chars.length <= 1 ? 'char' : 'word'
}

/**
 * Normalize OCR outputs: strip punctuation noise, drop empties,
 * classify char/word, and dedupe by spelling (keep highest confidence).
 */
export function normalizeOcrCandidates(
  raw: RawOcrCandidate[],
): NormalizedOcrCandidate[] {
  const bestBySpelling = new Map<string, NormalizedOcrCandidate>()

  for (const item of raw) {
    const spelling = stripNoise(item.spelling)
    if (!spelling) {
      continue
    }
    // Skip pure ASCII noise that is unlikely a 生字/生词.
    if (!/[\u4e00-\u9fff]/.test(spelling)) {
      continue
    }

    const confidence =
      typeof item.confidence === 'number' && Number.isFinite(item.confidence)
        ? item.confidence
        : 0
    const next: NormalizedOcrCandidate = {
      spelling,
      entryKind: inferEntryKind(spelling),
      confidence,
      markType: item.markType,
      bbox: item.bbox,
    }

    const prev = bestBySpelling.get(spelling)
    if (!prev || next.confidence > prev.confidence) {
      bestBySpelling.set(spelling, next)
    }
  }

  return [...bestBySpelling.values()].sort((a, b) => {
    const ay = a.bbox?.y ?? 0
    const by = b.bbox?.y ?? 0
    if (ay !== by) {
      return ay - by
    }
    const ax = a.bbox?.x ?? 0
    const bx = b.bbox?.x ?? 0
    return ax - bx
  })
}

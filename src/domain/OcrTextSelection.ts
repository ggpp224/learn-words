import { inferEntryKind } from './OcrCandidateNormalizer'

const CJK_OR_WORD = /[\u4e00-\u9fffA-Za-z0-9]/

/**
 * Keep characters useful for 生字/生词 picking; drop punctuation/spaces.
 */
export function extractSelectableChars(fullText: string): string[] {
  return [...fullText].filter((ch) => CJK_OR_WORD.test(ch))
}

/**
 * Slice a contiguous selection from selectable chars.
 */
export function sliceSelectableRange(
  chars: string[],
  start: number,
  end: number,
): { spelling: string; entryKind: 'char' | 'word' } | null {
  if (chars.length === 0) {
    return null
  }
  const a = Math.max(0, Math.min(start, end))
  const b = Math.min(chars.length - 1, Math.max(start, end))
  const spelling = chars.slice(a, b + 1).join('')
  if (!spelling || !/[\u4e00-\u9fff]/.test(spelling)) {
    return null
  }
  return { spelling, entryKind: inferEntryKind(spelling) }
}

/**
 * Join OCR lines into a display/full-text string for manual picking.
 */
export function joinOcrFullText(lines: string[]): string {
  return lines
    .map((line) => line.replace(/\s+/g, '').trim())
    .filter((line) => /[\u4e00-\u9fff]/.test(line))
    .join('\n')
}

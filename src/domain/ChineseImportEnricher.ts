import { toChinesePhonetic } from './ChinesePhonetic'

export interface ChineseImportDraft {
  spelling: string
  phonetic?: string | null
  meaning?: string | null
  entryKind?: 'char' | 'word' | null
}

export interface ChineseReferenceContent {
  phonetic?: string | null
  meaning?: string | null
}

export interface EnrichedChineseImport {
  spelling: string
  phonetic: string | null
  meaning: string
  entryKind: 'char' | 'word' | null
}

const PLACEHOLDER_MEANINGS = new Set([
  '（自定义）',
  '(自定义)',
  '（待补充）',
  '（待补充释义）',
  '待补充释义',
  '自定义',
])

export function isPlaceholderMeaning(
  meaning: string | null | undefined,
): boolean {
  const trimmed = String(meaning ?? '').trim()
  return !trimmed || PLACEHOLDER_MEANINGS.has(trimmed)
}

export function inferChineseEntryKind(
  spelling: string,
): 'char' | 'word' {
  const han = spelling.replace(/[^\u4e00-\u9fff]/g, '')
  return han.length <= 1 ? 'char' : 'word'
}

/**
 * Fill phonetic / meaning for a custom-book import row.
 * Prefer caller-provided values, then reference lookup, then generated pinyin.
 */
export function enrichChineseImportEntry(
  draft: ChineseImportDraft,
  reference: ChineseReferenceContent | null = null,
): EnrichedChineseImport {
  const spelling = draft.spelling.trim()
  const entryKind =
    draft.entryKind ?? (spelling ? inferChineseEntryKind(spelling) : null)

  const phonetic =
    draft.phonetic?.trim() ||
    reference?.phonetic?.trim() ||
    toChinesePhonetic(spelling)

  let meaning = draft.meaning?.trim() ?? ''
  if (isPlaceholderMeaning(meaning)) {
    meaning = reference?.meaning?.trim() ?? ''
  }
  if (isPlaceholderMeaning(meaning)) {
    meaning = '（待补充释义）'
  }

  return {
    spelling,
    phonetic: phonetic || null,
    meaning,
    entryKind,
  }
}

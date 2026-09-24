export interface OllamaVlRecognizeResult {
  fullText: string
  markedWords: string[]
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

/** Circled/underlined vocab is usually short; whole-line dumps get dropped. */
const MAX_MARKED_WORD_CHARS = 6

function onlyHan(text: string): string {
  return text.replace(/[^\u4e00-\u9fff]/g, '')
}

function keepChineseItems(
  items: unknown,
  fullText: string,
): string[] {
  if (!Array.isArray(items)) {
    return []
  }
  const fullHan = onlyHan(fullText)
  const longLineHans = new Set(
    fullText
      .split(/\r?\n/)
      .map((line) => onlyHan(line))
      .filter((line) => line.length > MAX_MARKED_WORD_CHARS),
  )
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of items) {
    const spelling = String(item ?? '')
      .replace(/\s+/g, '')
      .trim()
    if (!spelling || !/[\u4e00-\u9fff]/.test(spelling)) {
      continue
    }
    const han = onlyHan(spelling)
    if (!han) {
      continue
    }
    // Weak VL often returns whole lines; keep only short mark tokens.
    if (han.length > MAX_MARKED_WORD_CHARS) {
      continue
    }
    if (fullHan.length > MAX_MARKED_WORD_CHARS && han === fullHan) {
      continue
    }
    if (longLineHans.has(han)) {
      continue
    }
    if (seen.has(han)) {
      continue
    }
    seen.add(han)
    out.push(han)
  }
  return out
}

/**
 * Parse VL model chat content into fullText + markedWords.
 * Falls back to treating the whole content as fullText when JSON is invalid.
 */
export function parseOllamaVlResponse(raw: string): OllamaVlRecognizeResult {
  const content = String(raw ?? '').trim()
  if (!content) {
    return { fullText: '', markedWords: [] }
  }

  const jsonText = extractJsonObject(content)
  if (!jsonText) {
    return { fullText: content.replace(/\s+/g, ' ').trim(), markedWords: [] }
  }

  try {
    const parsed = JSON.parse(jsonText) as {
      fullText?: unknown
      markedWords?: unknown
      marked?: unknown
    }
    const fullText = String(parsed.fullText ?? '')
      .replace(/\r\n/g, '\n')
      .trim()
    const markedWords = keepChineseItems(
      parsed.markedWords ?? parsed.marked ?? [],
      fullText,
    )
    if (!fullText && markedWords.length === 0) {
      return { fullText: content.replace(/\s+/g, ' ').trim(), markedWords: [] }
    }
    return {
      fullText: fullText || markedWords.join(''),
      markedWords,
    }
  } catch {
    return { fullText: content.replace(/\s+/g, ' ').trim(), markedWords: [] }
  }
}

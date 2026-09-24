import { isPlaceholderMeaning } from './ChineseImportEnricher'

/**
 * Compose Mandarin speech for the 生字/生词 tip.
 *
 * Seed meanings for 生字 are often 组词 (e.g. 篱 → 篱笆). Prefer the
 * classroom pattern「篱笆的篱」; otherwise speak the spelling alone.
 * Gloss/definition is spoken separately with a「它的意思是」prefix.
 */
export function composeChineseDictationSpeech(
  spelling: string,
  meaning: string | null | undefined,
): string {
  const target = spelling.trim()
  if (!target) {
    return ''
  }

  const gloss = meaning?.trim() ?? ''
  if (
    gloss &&
    !isPlaceholderMeaning(gloss) &&
    gloss !== target &&
    gloss.includes(target)
  ) {
    return `${gloss}的${target}`
  }

  return target
}

const MEANING_SPEECH_PREFIX = '它的意思是'

/** Prefix gloss so listeners can tell 释义 apart from 生字/生词. */
export function composeChineseMeaningSpeech(
  meaning: string | null | undefined,
): string {
  const gloss = meaning?.trim() ?? ''
  if (!gloss || isPlaceholderMeaning(gloss)) {
    return ''
  }
  if (
    gloss.startsWith(MEANING_SPEECH_PREFIX) ||
    gloss.startsWith('释义是')
  ) {
    return gloss.startsWith('释义是')
      ? `${MEANING_SPEECH_PREFIX}${gloss.slice('释义是'.length)}`
      : gloss
  }
  return `${MEANING_SPEECH_PREFIX}${gloss}`
}

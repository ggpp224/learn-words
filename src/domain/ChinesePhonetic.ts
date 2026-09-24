import { pinyin } from 'pinyin-pro'

/**
 * Convert Hanzi spelling to spaced tone-mark pinyin (e.g. 「汉语」→「hàn yǔ」).
 * Returns null when there is no CJK character to convert.
 */
export function toChinesePhonetic(spelling: string): string | null {
  const text = String(spelling ?? '').trim()
  if (!text || !/[\u4e00-\u9fff]/.test(text)) {
    return null
  }
  const parts = pinyin(text, {
    toneType: 'symbol',
    type: 'array',
    nonZh: 'removed',
  }) as string[]
  const joined = parts
    .map((part) => String(part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' ')
  return joined || null
}

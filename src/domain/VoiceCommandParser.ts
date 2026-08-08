export type VoiceCommand = 'next' | 'replay' | null

const CANONICAL_NEXT = ['好了', '下一个', '下一词', '下一题'] as const
const CANONICAL_REPLAY = ['重读', '重新读', '再读一遍', 'repeat'] as const

/**
 * Common near-miss transcripts from local ASR for the closed command set.
 */
const NEXT_ALIASES = new Set<string>([
  ...CANONICAL_NEXT,
  '好啦',
  '好嘞',
  '好咧',
  '好勒',
  '好的',
  '号了',
  '浩了',
  '耗了',
  '那一个',
  '吓一个',
  '夏一个',
  '下衣个',
  '下一哥',
  '下移个',
  '下个',
  '下壹个',
  '下一下',
  '下亿个',
])

const REPLAY_ALIASES = new Set<string>([
  ...CANONICAL_REPLAY,
  '再读',
  '再读一次',
  '重新朗读',
  '再朗读',
  '读一遍',
  '再念',
  '再念一遍',
  '重念',
  '再说一遍',
])

function stripFillers(text: string): string {
  return text
    .replace(/^[啊嗯呃哦喔额呀吧嘛]+/u, '')
    .replace(/[啊嗯呃哦喔额呀吧嘛]+$/u, '')
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length

  const prev = new Array<number>(b.length + 1)
  const curr = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      )
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j] ?? 0
    }
  }
  return prev[b.length] ?? b.length
}

function isCloseToAny(text: string, targets: readonly string[]): boolean {
  // Only correct short utterances — long free speech stays untouched.
  if (text.length < 2 || text.length > 6) {
    return false
  }
  for (const target of targets) {
    if (editDistance(text, target) <= 1) {
      return true
    }
  }
  return false
}

function normalizeTranscript(transcript: string): string {
  return stripFillers(
    transcript
      .replace(/\s+/g, '')
      .replace(/[。．.！!？?，,、；;：:…·•"'“”‘’（）()【】\[\]《》<>]/g, '')
      .trim(),
  ).toLowerCase()
}

export const VoiceCommandParser = {
  /**
   * Map ASR text to a dictation command.
   * Uses exact match → alias table → short-edit fuzzy match.
   * This is closed-set command correction, not open-domain ASR rewriting.
   */
  parse(transcript: string): VoiceCommand {
    const text = normalizeTranscript(transcript)
    if (!text) {
      return null
    }
    if (REPLAY_ALIASES.has(text) || isCloseToAny(text, CANONICAL_REPLAY)) {
      return 'replay'
    }
    if (NEXT_ALIASES.has(text) || isCloseToAny(text, CANONICAL_NEXT)) {
      return 'next'
    }
    return null
  },
}

export interface EnglishShadowScore {
  /** 0–100 */
  score: number
  targetTokens: string[]
  heardTokens: string[]
  matchedCount: number
  missingTokens: string[]
  extraTokens: string[]
}

/** Normalize English for shadowing compare: lower case, strip punctuation. */
export function normalizeEnglishUtterance(text: string): string[] {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
}

/**
 * Score how closely heard ASR matches the target sentence.
 * Uses ordered token overlap (sequence) blended with bag-of-words recall.
 */
export function scoreEnglishShadow(
  target: string,
  heard: string,
): EnglishShadowScore {
  const targetTokens = normalizeEnglishUtterance(target)
  const heardTokens = normalizeEnglishUtterance(heard)

  if (targetTokens.length === 0) {
    return {
      score: heardTokens.length === 0 ? 100 : 0,
      targetTokens,
      heardTokens,
      matchedCount: 0,
      missingTokens: [],
      extraTokens: [...heardTokens],
    }
  }

  const targetBag = new Map<string, number>()
  for (const token of targetTokens) {
    targetBag.set(token, (targetBag.get(token) ?? 0) + 1)
  }
  const heardBag = new Map<string, number>()
  for (const token of heardTokens) {
    heardBag.set(token, (heardBag.get(token) ?? 0) + 1)
  }

  let bagMatched = 0
  const missingTokens: string[] = []
  for (const [token, need] of targetBag) {
    const got = heardBag.get(token) ?? 0
    bagMatched += Math.min(need, got)
    for (let i = 0; i < Math.max(0, need - got); i += 1) {
      missingTokens.push(token)
    }
  }
  const extraTokens: string[] = []
  for (const [token, got] of heardBag) {
    const need = targetBag.get(token) ?? 0
    for (let i = 0; i < Math.max(0, got - need); i += 1) {
      extraTokens.push(token)
    }
  }

  // Longest ordered subsequence match against target.
  let ti = 0
  let ordered = 0
  for (const token of heardTokens) {
    if (ti < targetTokens.length && token === targetTokens[ti]) {
      ordered += 1
      ti += 1
    }
  }

  const bagRatio = bagMatched / targetTokens.length
  const orderRatio = ordered / targetTokens.length
  const score = Math.round(100 * (0.55 * bagRatio + 0.45 * orderRatio))

  return {
    score: Math.max(0, Math.min(100, score)),
    targetTokens,
    heardTokens,
    matchedCount: bagMatched,
    missingTokens,
    extraTokens,
  }
}

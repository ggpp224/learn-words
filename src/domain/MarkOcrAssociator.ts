import type { BBox, DetectedMark, MarkType } from './RedMarkDetector'
import { isRedInk } from './RedMarkDetector'
import type { RawOcrCandidate } from './OcrCandidateNormalizer'

export interface OcrLineBox {
  text: string
  confidence: number
  box: BBox
}

function boxFromPoints(points: Array<[number, number] | number[]>): BBox | null {
  if (!points?.length) {
    return null
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    const x = Number(p[0])
    const y = Number(p[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      continue
    }
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  if (!Number.isFinite(minX) || maxX < minX || maxY < minY) {
    return null
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  }
}

export function ocrBoxFromPoints(
  points: Array<[number, number] | number[]> | undefined,
): BBox | null {
  if (!points) {
    return null
  }
  return boxFromPoints(points)
}

/**
 * Replace red-pen pixels with white so OCR reads handwriting without mark strokes.
 */
export function whitenRedInk(image: {
  width: number
  height: number
  data: Uint8Array | Uint8ClampedArray
}): Uint8Array {
  const out = new Uint8Array(image.data.length)
  out.set(image.data)
  for (let i = 0; i < out.length; i += 4) {
    const r = out[i]!
    const g = out[i + 1]!
    const b = out[i + 2]!
    const a = out[i + 3]!
    if (isRedInk(r, g, b, a)) {
      out[i] = 255
      out[i + 1] = 255
      out[i + 2] = 255
    }
  }
  return out
}

export function splitLineIntoCharBoxes(
  text: string,
  lineBox: BBox,
): Array<{ char: string; box: BBox }> {
  const chars = [...text]
  if (chars.length === 0 || lineBox.width <= 0) {
    return []
  }
  const charW = lineBox.width / chars.length
  return chars.map((char, index) => ({
    char,
    box: {
      x: lineBox.x + index * charW,
      y: lineBox.y,
      width: charW,
      height: lineBox.height,
    },
  }))
}

function markFocus(mark: DetectedMark): { x: number; y: number } {
  if (mark.markType === 'underline') {
    return {
      x: mark.markBounds.x + mark.markBounds.width / 2,
      // Text sits above the stroke.
      y: mark.markBounds.y - Math.max(12, mark.markBounds.height * 3),
    }
  }
  return {
    x: mark.markBounds.x + mark.markBounds.width / 2,
    y: mark.markBounds.y + mark.markBounds.height / 2,
  }
}

function estimateTargetLength(
  mark: DetectedMark,
  avgCharWidth: number,
): number {
  const width = Math.max(mark.markBounds.width, mark.crop.width * 0.6)
  const byWidth = Math.round(width / Math.max(avgCharWidth, 1))
  if (mark.markType === 'circle') {
    return Math.min(3, Math.max(1, byWidth || 2))
  }
  // Underlines on 生词 are usually 2 characters.
  return Math.min(4, Math.max(2, byWidth || 2))
}

/**
 * Pick a contiguous char run centered on the mark focus point.
 * More stable than raw overlap for handwritten proportional spacing.
 */
export function collectCharsForMark(
  mark: DetectedMark,
  charBoxes: Array<{ char: string; box: BBox }>,
): string {
  if (charBoxes.length === 0) {
    return ''
  }

  const focus = markFocus(mark)
  const avgCharWidth =
    charBoxes.reduce((sum, item) => sum + item.box.width, 0) /
    charBoxes.length
  const targetLen = estimateTargetLength(mark, avgCharWidth)

  let anchor = 0
  let bestDist = Infinity
  for (let i = 0; i < charBoxes.length; i += 1) {
    const item = charBoxes[i]!
    const cx = item.box.x + item.box.width / 2
    const cy = item.box.y + item.box.height / 2
    const dist =
      mark.markType === 'underline'
        ? Math.abs(cx - focus.x) + Math.abs(cy - focus.y) * 0.2
        : Math.hypot(cx - focus.x, cy - focus.y)
    if (dist < bestDist) {
      bestDist = dist
      anchor = i
    }
  }

  let start = anchor
  let end = anchor
  while (end - start + 1 < targetLen) {
    const canLeft = start > 0
    const canRight = end < charBoxes.length - 1
    if (!canLeft && !canRight) {
      break
    }
    if (!canLeft) {
      end += 1
      continue
    }
    if (!canRight) {
      start -= 1
      continue
    }
    const left = charBoxes[start - 1]!
    const right = charBoxes[end + 1]!
    const leftCx = left.box.x + left.box.width / 2
    const rightCx = right.box.x + right.box.width / 2
    if (Math.abs(leftCx - focus.x) <= Math.abs(rightCx - focus.x)) {
      start -= 1
    } else {
      end += 1
    }
  }

  return charBoxes
    .slice(start, end + 1)
    .map((item) => item.char)
    .join('')
}

function pickBestLine(
  mark: DetectedMark,
  lines: OcrLineBox[],
): OcrLineBox | null {
  if (lines.length === 0) {
    return null
  }
  const focus = markFocus(mark)
  let best: OcrLineBox | null = null
  let bestDist = Infinity
  for (const line of lines) {
    const cy = line.box.y + line.box.height / 2
    const withinX =
      focus.x >= line.box.x - line.box.width * 0.1 &&
      focus.x <= line.box.x + line.box.width * 1.1
    const dist = Math.abs(cy - focus.y) + (withinX ? 0 : 80)
    if (dist < bestDist) {
      bestDist = dist
      best = line
    }
  }
  return best
}

/**
 * Map detected red marks onto full-page OCR lines and extract marked spellings.
 */
export function associateMarksWithOcrLines(
  marks: DetectedMark[],
  lines: OcrLineBox[],
): RawOcrCandidate[] {
  if (marks.length === 0 || lines.length === 0) {
    return []
  }

  const results: RawOcrCandidate[] = []
  const cjkLines = lines.filter((line) => /[\u4e00-\u9fff]/.test(line.text))

  for (const mark of marks) {
    const line = pickBestLine(mark, cjkLines)
    if (!line) {
      continue
    }
    const chars = splitLineIntoCharBoxes(line.text, line.box)
    const spelling = collectCharsForMark(mark, chars).trim()
    if (!spelling) {
      continue
    }
    results.push({
      spelling,
      confidence: line.confidence,
      markType: mark.markType,
      bbox: mark.crop,
    })
  }

  return results
}

export type { MarkType }

import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { detectRedMarks } from '@/domain/RedMarkDetector'
import {
  associateMarksWithOcrLines,
  ocrBoxFromPoints,
  whitenRedInk,
} from '@/domain/MarkOcrAssociator'
import { normalizeOcrCandidates } from '@/domain/OcrCandidateNormalizer'

const require = createRequire(import.meta.url)
const sharp = require('sharp') as typeof import('sharp')

describe('marked OCR pipeline (synth)', () => {
  it('detects circle+underline and associates 测试/能力', async () => {
    const width = 900
    const height = 220
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="#fafafa"/>
  <text x="50" y="120" font-size="40" font-family="PingFang SC, Heiti SC, sans-serif" fill="#1a1a1a">测试验证物业财—系统前端公共能力</text>
  <ellipse cx="90" cy="108" rx="48" ry="32" fill="none" stroke="#e31c23" stroke-width="4"/>
  <line x1="760" y1="138" x2="860" y2="138" stroke="#e31c23" stroke-width="5" stroke-linecap="round"/>
</svg>`
    const buf = await sharp(Buffer.from(svg)).png().toBuffer()
    const { data, info } = await sharp(buf)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const rgba = new Uint8Array(
      data.buffer,
      data.byteOffset,
      data.byteLength,
    )
    const marks = detectRedMarks({
      width: info.width,
      height: info.height,
      data: rgba,
    })
    expect(marks.some((m) => m.markType === 'circle')).toBe(true)
    expect(marks.some((m) => m.markType === 'underline')).toBe(true)

    // Use known-good OCR line geometry (even split) to validate association.
    const text = '测试验证物业财—系统前端公共能力'
    const lineBox = { x: 50, y: 90, width: 820, height: 40 }
    const assoc = normalizeOcrCandidates(
      associateMarksWithOcrLines(marks, [
        { text, confidence: 0.9, box: lineBox },
      ]),
    )
    const spellings = assoc.map((a) => a.spelling)
    expect(spellings).toContain('测试')
    expect(spellings).toContain('能力')

    // Whiten red ink should remove mark pixels.
    const cleaned = whitenRedInk({
      width: info.width,
      height: info.height,
      data: rgba,
    })
    let redLeft = 0
    for (let i = 0; i < cleaned.length; i += 4) {
      // After whitening, saturated red should be gone.
      if (
        cleaned[i]! > 200 &&
        cleaned[i + 1]! < 80 &&
        cleaned[i + 2]! < 80
      ) {
        redLeft += 1
      }
    }
    expect(redLeft).toBe(0)

    // ocrBoxFromPoints sanity
    expect(
      ocrBoxFromPoints([
        [0, 0],
        [10, 0],
        [10, 5],
        [0, 5],
      ]),
    ).toEqual({ x: 0, y: 0, width: 10, height: 5 })
  }, 20000)
})

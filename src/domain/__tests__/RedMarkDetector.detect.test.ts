import { describe, expect, it } from 'vitest'
import {
  detectRedMarks,
  isRedInk,
  type RgbaImage,
} from '@/domain/RedMarkDetector'

function createBlank(width: number, height: number): RgbaImage {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4).fill(255),
  }
}

function fillRect(
  image: RgbaImage,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgba: [number, number, number, number],
) {
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const i = (y * image.width + x) * 4
      image.data[i] = rgba[0]
      image.data[i + 1] = rgba[1]
      image.data[i + 2] = rgba[2]
      image.data[i + 3] = rgba[3]
    }
  }
}

/** Draw a hollow red rectangle (ring-like) as a synthetic circle mark. */
function drawRedRing(
  image: RgbaImage,
  left: number,
  top: number,
  right: number,
  bottom: number,
  thickness = 2,
) {
  const red: [number, number, number, number] = [220, 30, 30, 255]
  fillRect(image, left, top, right, top + thickness - 1, red)
  fillRect(image, left, bottom - thickness + 1, right, bottom, red)
  fillRect(image, left, top, left + thickness - 1, bottom, red)
  fillRect(image, right - thickness + 1, top, right, bottom, red)
}

describe('RedMarkDetector', () => {
  it('classifies saturated red as ink', () => {
    expect(isRedInk(220, 20, 20)).toBe(true)
    expect(isRedInk(40, 40, 40)).toBe(false)
    expect(isRedInk(30, 180, 40)).toBe(false)
  })

  it('accepts dark red ballpoint tones', () => {
    expect(isRedInk(90, 35, 30)).toBe(true)
    expect(isRedInk(110, 40, 38)).toBe(true)
    // Warm dark handwriting should not count as a red mark.
    expect(isRedInk(68, 46, 35)).toBe(false)
    expect(isRedInk(50, 45, 40)).toBe(false)
  })

  it('detects a red ring as circle crop', () => {
    const image = createBlank(80, 80)
    drawRedRing(image, 20, 20, 50, 50, 2)
    const marks = detectRedMarks(image, { minArea: 10 })
    expect(marks.length).toBeGreaterThanOrEqual(1)
    expect(marks.some((m) => m.markType === 'circle')).toBe(true)
    const circle = marks.find((m) => m.markType === 'circle')!
    expect(circle.crop.width).toBeGreaterThan(0)
    expect(circle.crop.height).toBeGreaterThan(0)
  })

  it('detects a red underline band', () => {
    const image = createBlank(120, 60)
    fillRect(image, 20, 40, 90, 44, [230, 25, 25, 255])
    const marks = detectRedMarks(image, { minArea: 10 })
    expect(marks.some((m) => m.markType === 'underline')).toBe(true)
    const line = marks.find((m) => m.markType === 'underline')!
    // Crop should sit above the underline.
    expect(line.crop.y).toBeLessThan(line.markBounds.y)
  })

  it('returns empty when no red marks', () => {
    const image = createBlank(40, 40)
    fillRect(image, 5, 5, 20, 20, [40, 120, 200, 255])
    expect(detectRedMarks(image)).toEqual([])
  })
})

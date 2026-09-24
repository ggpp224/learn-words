export type MarkType = 'circle' | 'underline'

export interface BBox {
  x: number
  y: number
  width: number
  height: number
}

export interface DetectedMark {
  markType: MarkType
  /** Crop region containing the marked text (inside circle / above underline). */
  crop: BBox
  /** Approximate mark stroke bounds. */
  markBounds: BBox
}

export interface RgbaImage {
  width: number
  height: number
  /** Row-major RGBA, length = width * height * 4 */
  data: Uint8Array | Uint8ClampedArray
}

export interface RedMarkDetectorOptions {
  /** Minimum red mask pixels for a component to count. */
  minArea?: number
  /** Max component area as fraction of image (filter full-page noise). */
  maxAreaRatio?: number
  /** Merge components whose boxes are within this distance (px). */
  mergeGap?: number
}

function rgbToHsv(
  r: number,
  g: number,
  b: number,
): { h: number; s: number; v: number } {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === rn) {
      h = ((gn - bn) / d) % 6
    } else if (max === gn) {
      h = (bn - rn) / d + 2
    } else {
      h = (rn - gn) / d + 4
    }
    h *= 60
    if (h < 0) {
      h += 360
    }
  }
  const s = max === 0 ? 0 : d / max
  return { h, s, v: max }
}

/**
 * True for red / dark-red / magenta pen ink.
 * Avoid treating warm-tinted black handwriting as marks.
 */
export function isRedInk(r: number, g: number, b: number, a = 255): boolean {
  if (a < 128) {
    return false
  }

  const { h, s, v } = rgbToHsv(r, g, b)
  // Saturated red / pink / magenta pen (reject muddy warm dark ink).
  if (
    s >= 0.32 &&
    v >= 0.3 &&
    (h >= 340 || h <= 28 || (h >= 300 && h <= 345))
  ) {
    return true
  }

  // Dark red ballpoint: R clearly dominates, not near-gray brown ink.
  const maxGB = Math.max(g, b)
  const dominance = r - maxGB
  if (
    r >= 55 &&
    dominance >= 28 &&
    maxGB <= 85 &&
    r >= maxGB * 1.55 &&
    (h >= 330 || h <= 35 || (h >= 300 && h <= 350))
  ) {
    return true
  }

  return false
}

interface Component {
  minX: number
  minY: number
  maxX: number
  maxY: number
  area: number
}

function buildRedMask(image: RgbaImage): Uint8Array {
  const mask = new Uint8Array(image.width * image.height)
  const { data, width, height } = image
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      const r = data[i]!
      const g = data[i + 1]!
      const b = data[i + 2]!
      const a = data[i + 3]!
      mask[y * width + x] = isRedInk(r, g, b, a) ? 1 : 0
    }
  }
  return mask
}

function connectedComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minArea: number,
): Component[] {
  const visited = new Uint8Array(mask.length)
  const components: Component[] = []

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x
      if (!mask[start] || visited[start]) {
        continue
      }

      let minX = x
      let maxX = x
      let minY = y
      let maxY = y
      let area = 0
      const stack: number[] = [start]
      visited[start] = 1

      while (stack.length > 0) {
        const idx = stack.pop()!
        const cx = idx % width
        const cy = (idx / width) | 0
        area += 1
        if (cx < minX) minX = cx
        if (cx > maxX) maxX = cx
        if (cy < minY) minY = cy
        if (cy > maxY) maxY = cy

        const neighbors = [
          idx - 1,
          idx + 1,
          idx - width,
          idx + width,
          idx - width - 1,
          idx - width + 1,
          idx + width - 1,
          idx + width + 1,
        ]
        for (const n of neighbors) {
          if (n < 0 || n >= mask.length || visited[n] || !mask[n]) {
            continue
          }
          const nx = n % width
          const ny = (n / width) | 0
          if (Math.abs(nx - cx) > 1 || Math.abs(ny - cy) > 1) {
            continue
          }
          visited[n] = 1
          stack.push(n)
        }
      }

      if (area >= minArea) {
        components.push({ minX, minY, maxX, maxY, area })
      }
    }
  }

  return components
}

function boxGap(a: Component, b: Component): number {
  const dx = Math.max(0, Math.max(a.minX, b.minX) - Math.min(a.maxX, b.maxX) - 1)
  const dy = Math.max(0, Math.max(a.minY, b.minY) - Math.min(a.maxY, b.maxY) - 1)
  return Math.hypot(dx, dy)
}

/** Merge nearby fragments (broken circle arcs) into single marks. */
function mergeComponents(components: Component[], gap: number): Component[] {
  if (components.length <= 1) {
    return components
  }
  const items = components.map((c) => ({ ...c }))
  let merged = true
  while (merged) {
    merged = false
    outer: for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i]!
        const b = items[j]!
        if (boxGap(a, b) <= gap) {
          items[i] = {
            minX: Math.min(a.minX, b.minX),
            minY: Math.min(a.minY, b.minY),
            maxX: Math.max(a.maxX, b.maxX),
            maxY: Math.max(a.maxY, b.maxY),
            area: a.area + b.area,
          }
          items.splice(j, 1)
          merged = true
          break outer
        }
      }
    }
  }
  return items
}

function classifyMark(comp: Component): MarkType {
  const w = comp.maxX - comp.minX + 1
  const h = comp.maxY - comp.minY + 1
  const aspect = w / Math.max(h, 1)
  const boxArea = w * h
  const fill = comp.area / Math.max(boxArea, 1)

  if (aspect >= 2.2 && h <= Math.max(16, w * 0.35)) {
    return 'underline'
  }
  if (aspect >= 0.45 && aspect <= 2.0 && fill < 0.65) {
    return 'circle'
  }
  return aspect >= 2 ? 'underline' : 'circle'
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

function cropForMark(
  markType: MarkType,
  bounds: BBox,
  imageWidth: number,
  imageHeight: number,
): BBox {
  if (markType === 'underline') {
    const band = Math.max(28, Math.round(Math.max(bounds.height * 5, bounds.width * 0.35)))
    const y = clamp(bounds.y - band, 0, imageHeight - 1)
    const height = clamp(bounds.y + bounds.height - y + 2, 1, imageHeight - y)
    const padX = Math.max(8, Math.round(bounds.width * 0.08))
    const x = clamp(bounds.x - padX, 0, imageWidth - 1)
    const width = clamp(bounds.width + padX * 2, 1, imageWidth - x)
    return { x, y, width, height }
  }

  // Circle: light inset + outer pad so short words stay inside the crop.
  const insetX = Math.max(1, Math.round(bounds.width * 0.1))
  const insetY = Math.max(1, Math.round(bounds.height * 0.1))
  const pad = Math.max(4, Math.round(Math.min(bounds.width, bounds.height) * 0.08))
  const x = clamp(bounds.x + insetX - pad, 0, imageWidth - 1)
  const y = clamp(bounds.y + insetY - pad, 0, imageHeight - 1)
  const width = clamp(bounds.width - insetX * 2 + pad * 2, 8, imageWidth - x)
  const height = clamp(bounds.height - insetY * 2 + pad * 2, 8, imageHeight - y)
  return { x, y, width, height }
}

/**
 * Detect red-pen circles and underlines on an RGBA image and return crop boxes
 * for the marked text regions.
 */
export function detectRedMarks(
  image: RgbaImage,
  options: RedMarkDetectorOptions = {},
): DetectedMark[] {
  const minArea = options.minArea ?? 10
  const maxAreaRatio = options.maxAreaRatio ?? 0.12
  const mergeGap = options.mergeGap ?? 8
  const mask = buildRedMask(image)
  const components = mergeComponents(
    connectedComponents(mask, image.width, image.height, minArea),
    mergeGap,
  )
  const maxArea = image.width * image.height * maxAreaRatio
  const maxCircleWidth = image.width * 0.45
  const maxUnderlineWidth = image.width * 0.85
  const results: DetectedMark[] = []

  for (const comp of components) {
    if (comp.area > maxArea) {
      continue
    }
    const markBounds: BBox = {
      x: comp.minX,
      y: comp.minY,
      width: comp.maxX - comp.minX + 1,
      height: comp.maxY - comp.minY + 1,
    }
    if (markBounds.width < 6 || markBounds.height < 3) {
      continue
    }
    const markType = classifyMark(comp)
    const maxWidth =
      markType === 'underline' ? maxUnderlineWidth : maxCircleWidth
    if (markBounds.width > maxWidth) {
      continue
    }
    const crop = cropForMark(markType, markBounds, image.width, image.height)
    if (crop.width < 6 || crop.height < 6) {
      continue
    }
    results.push({ markType, crop, markBounds })
  }

  return results.sort((a, b) => {
    if (a.crop.y !== b.crop.y) {
      return a.crop.y - b.crop.y
    }
    return a.crop.x - b.crop.x
  })
}

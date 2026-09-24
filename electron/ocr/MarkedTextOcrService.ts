import { createRequire } from 'node:module'
import { normalizeOcrCandidates } from '../../src/domain/OcrCandidateNormalizer'
import { OllamaVlEngine } from './OllamaVlEngine'

export interface RecognizeMarkedResult {
  candidates: ReturnType<typeof normalizeOcrCandidates>
  markCount: number
  fullText: string
  message?: string
}

const require = createRequire(import.meta.url)
const sharp = require('sharp') as typeof import('sharp')

export class MarkedTextOcrService {
  private readonly engine = new OllamaVlEngine()

  async recognizeFromBase64(imageBase64: string): Promise<RecognizeMarkedResult> {
    const buffer = decodeImageBase64(imageBase64)
    return this.recognizeFromBuffer(buffer)
  }

  async recognizeFromBuffer(buffer: Buffer): Promise<RecognizeMarkedResult> {
    const prepared = await sharp(buffer)
      .rotate()
      .resize({
        width: 1280,
        height: 1280,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer()

    let recognized: Awaited<ReturnType<OllamaVlEngine['recognizeImage']>>
    try {
      recognized = await this.engine.recognizeImage(prepared)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : '本地视觉识别失败，请检查 Ollama'
      return {
        candidates: [],
        markCount: 0,
        fullText: '',
        message,
      }
    }

    const candidates = normalizeOcrCandidates(
      recognized.markedWords.map((spelling) => ({
        spelling,
        confidence: 0.8,
        markType: 'manual' as const,
      })),
    )

    const fullText = recognized.fullText.trim()
    if (!fullText && candidates.length === 0) {
      return {
        candidates: [],
        markCount: 0,
        fullText: '',
        message: '未识别到文字。请换更清晰的照片后重试',
      }
    }

    const parts: string[] = []
    if (fullText) {
      parts.push(
        `全文已识别 ${countCjk(fullText)} 字，可在下方划选生字词`,
      )
    }
    if (candidates.length > 0) {
      parts.push(`模型标出圈画词 ${candidates.length} 个（可改可删）`)
    } else {
      parts.push('未自动标出圈画词，请直接划选全文入库')
    }

    return {
      candidates,
      markCount: candidates.length,
      fullText,
      message: parts.join('。'),
    }
  }
}

function countCjk(fullText: string): number {
  return [...fullText].filter((ch) => /[\u4e00-\u9fff]/.test(ch)).length
}

function decodeImageBase64(input: string): Buffer {
  const trimmed = input.trim()
  const dataUrl = /^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/s.exec(trimmed)
  const payload = dataUrl ? dataUrl[1]! : trimmed
  return Buffer.from(payload, 'base64')
}

import { createRequire } from 'node:module'
import type { EnDialogueScriptDraft } from '../../src/domain/EnDialogueScriptParser'
import { OllamaVlEngine } from './OllamaVlEngine'

export interface RecognizeEnDialogueResult {
  draft: EnDialogueScriptDraft
  message?: string
}

const require = createRequire(import.meta.url)
const sharp = require('sharp') as typeof import('sharp')

/**
 * OCR service that extracts English textbook dialogue lines from page photos.
 */
export class EnDialogueOcrService {
  private readonly engine = new OllamaVlEngine()

  async recognizeFromBase64(
    imageBase64: string,
  ): Promise<RecognizeEnDialogueResult> {
    const buffer = decodeImageBase64(imageBase64)
    return this.recognizeFromBuffer(buffer)
  }

  async recognizeFromBuffers(
    buffers: Buffer[],
  ): Promise<RecognizeEnDialogueResult> {
    const merged: EnDialogueScriptDraft = {
      title: '',
      lines: [],
    }
    const errors: string[] = []
    for (let pageIndex = 0; pageIndex < buffers.length; pageIndex += 1) {
      const buffer = buffers[pageIndex]!
      const one = await this.recognizeFromBuffer(buffer)
      if (one.message && one.draft.lines.length === 0) {
        errors.push(one.message)
        continue
      }
      if (!merged.title && one.draft.title) {
        merged.title = one.draft.title
      }
      for (const line of one.draft.lines) {
        merged.lines.push({
          ...line,
          pageSeq: pageIndex,
        })
      }
    }
    if (merged.lines.length === 0) {
      return {
        draft: merged,
        message:
          errors[0] ??
          '未识别到英文台词。请换更清晰的课页图，或检查 Ollama',
      }
    }
    return {
      draft: {
        title: merged.title || 'Imported lesson',
        lines: merged.lines,
      },
      message: `已抽取 ${merged.lines.length} 句台词，可编辑后入库`,
    }
  }

  async recognizeFromBuffer(buffer: Buffer): Promise<RecognizeEnDialogueResult> {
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

    try {
      const draft = await this.engine.recognizeDialogueScript(prepared)
      if (draft.lines.length === 0) {
        return {
          draft,
          message: '本页未识别到对话台词',
        }
      }
      return {
        draft,
        message: `本页抽取 ${draft.lines.length} 句`,
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : '本地视觉识别失败，请检查 Ollama'
      return {
        draft: { title: '', lines: [] },
        message,
      }
    }
  }
}

function decodeImageBase64(input: string): Buffer {
  const trimmed = input.trim()
  const dataUrl = /^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/s.exec(trimmed)
  const payload = dataUrl ? dataUrl[1]! : trimmed
  return Buffer.from(payload, 'base64')
}

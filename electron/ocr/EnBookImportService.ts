import fs from 'node:fs'
import path from 'node:path'
import {
  inferEnBookMeta,
  planEnBookLessons,
  type EnBookImageFile,
} from '../../src/domain/EnBookLessonPlanner'
import type { SqliteRepos } from '../db/SqliteRepos'
import { EnDialogueOcrService } from './EnDialogueOcrService'

export interface EnBookImportProgress {
  phase: 'scan' | 'lesson' | 'done' | 'error'
  current: number
  total: number
  title: string
  message: string
  imported: number
  skipped: number
  failed: number
}

export interface EnBookImportResult {
  folderPath: string
  totalLessons: number
  imported: number
  skipped: number
  failed: number
  failures: Array<{ title: string; reason: string }>
}

const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif'])

/**
 * Scan a local English textbook folder (Unit/Lesson JPGs) and import each lesson.
 */
export class EnBookImportService {
  private readonly ocr = new EnDialogueOcrService()

  constructor(private readonly repo: SqliteRepos) {}

  async importFromFolder(
    folderPath: string,
    onProgress?: (progress: EnBookImportProgress) => void,
  ): Promise<EnBookImportResult> {
    const root = path.resolve(folderPath)
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
      throw new Error('请选择有效的课本根目录')
    }

    const meta = inferEnBookMeta(path.basename(root))
    const files = listImageFiles(root)
    const plans = planEnBookLessons(files)

    onProgress?.({
      phase: 'scan',
      current: 0,
      total: plans.length,
      title: meta.bookTitle,
      message: `已扫描到 ${plans.length} 课（仅 Lesson 目录）`,
      imported: 0,
      skipped: 0,
      failed: 0,
    })

    if (plans.length === 0) {
      throw new Error(
        '未找到 Unit N / Lesson M 结构的课页图片。请选择如「英语_三年级上册」这类根目录',
      )
    }

    const cleared = this.repo.clearAllCustomEnScripts()
    onProgress?.({
      phase: 'scan',
      current: 0,
      total: plans.length,
      title: meta.bookTitle,
      message:
        cleared > 0
          ? `已清除旧课文 ${cleared} 课，开始导入 ${plans.length} 课（台词+课页）…`
          : `开始导入 ${plans.length} 课（台词+课页，供对话/点读共用）…`,
      imported: 0,
      skipped: 0,
      failed: 0,
    })

    let imported = 0
    let skipped = 0
    let failed = 0
    const failures: Array<{ title: string; reason: string }> = []

    for (let i = 0; i < plans.length; i += 1) {
      const plan = plans[i]!
      onProgress?.({
        phase: 'lesson',
        current: i + 1,
        total: plans.length,
        title: plan.title,
        message: `正在识别 Unit ${plan.unit} · ${plan.title}（${plan.imagePaths.length} 页）…`,
        imported,
        skipped,
        failed,
      })

      if (plan.imagePaths.length === 0) {
        failed += 1
        failures.push({
          title: plan.title,
          reason: '该课没有课页图片',
        })
        continue
      }

      try {
        const buffers = plan.imagePaths.map((imagePath) =>
          fs.readFileSync(imagePath),
        )
        const recognized = await this.ocr.recognizeFromBuffers(buffers)
        if (recognized.draft.lines.length === 0) {
          failed += 1
          failures.push({
            title: plan.title,
            reason: recognized.message ?? '未识别到台词',
          })
          continue
        }

        this.repo.importEnScript({
          title: recognized.draft.title?.trim() || plan.title,
          grade: meta.grade,
          term: meta.term,
          unit: plan.unit,
          lesson: plan.lesson,
          unitTitle: plan.unitTitle,
          lines: recognized.draft.lines,
          pagePaths: plan.imagePaths,
        })
        imported += 1
      } catch (error) {
        failed += 1
        failures.push({
          title: plan.title,
          reason: error instanceof Error ? error.message : '导入失败',
        })
      }
    }

    const result: EnBookImportResult = {
      folderPath: root,
      totalLessons: plans.length,
      imported,
      skipped,
      failed,
      failures,
    }

    onProgress?.({
      phase: 'done',
      current: plans.length,
      total: plans.length,
      title: meta.bookTitle,
      message: `完成：成功 ${imported}，跳过 ${skipped}，失败 ${failed}`,
      imported,
      skipped,
      failed,
    })

    return result
  }
}

function listImageFiles(root: string): EnBookImageFile[] {
  const out: EnBookImageFile[] = []

  const walk = (dir: string, parts: string[]) => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue
      }
      const full = path.join(dir, entry.name)
      const nextParts = [...parts, entry.name]
      if (entry.isDirectory()) {
        walk(full, nextParts)
        continue
      }
      if (!entry.isFile()) {
        continue
      }
      const ext = path.extname(entry.name).toLowerCase()
      if (!IMAGE_EXT.has(ext)) {
        continue
      }
      out.push({ path: full, relativeParts: nextParts })
    }
  }

  walk(root, [])
  return out
}

/** Public helper for attaching pages from a book folder. */
export function listEnBookImageFiles(root: string): EnBookImageFile[] {
  return listImageFiles(path.resolve(root))
}

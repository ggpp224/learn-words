import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
  systemPreferences,
  type IpcMainInvokeEvent,
  type IpcMainEvent,
} from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SqliteRepos } from './db/SqliteRepos'
import { ensureSeedData } from './db/seed'
import { LocalKwsService } from './speech/LocalKwsService'
import { MarkedTextOcrService } from './ocr/MarkedTextOcrService'
import { EnDialogueOcrService } from './ocr/EnDialogueOcrService'
import { EnBookImportService, listEnBookImageFiles } from './ocr/EnBookImportService'
import {
  findLessonPagePaths,
  planEnBookLessons,
} from '../src/domain/EnBookLessonPlanner'
import { ChineseGlossEngine } from './dict/ChineseGlossEngine'
import {
  enrichChineseImportEntry,
  isPlaceholderMeaning,
} from '../src/domain/ChineseImportEnricher'
import { IpcChannels } from '../src/shared/ipc'
import type {
  EnScript,
  EnScriptImportInput,
  EnScriptLine,
  EnScriptPage,
  ImportWordEntry,
  Word,
  Wordbook,
  WrongWord,
} from '../src/shared/ipc'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.DIST_ELECTRON = path.join(__dirname)
process.env.DIST = path.join(__dirname, '../dist')
process.env.VITE_PUBLIC = process.env.VITE_DEV_SERVER_URL
  ? path.join(__dirname, '../public')
  : process.env.DIST

let mainWindow: BrowserWindow | null = null
let repo: SqliteRepos | null = null
const kwsService = new LocalKwsService()
const ocrService = new MarkedTextOcrService()
const enDialogueOcrService = new EnDialogueOcrService()
const glossEngine = new ChineseGlossEngine()

async function enrichImportEntriesWithGloss(
  wordbookId: number,
  entries: ImportWordEntry[],
): Promise<ImportWordEntry[]> {
  const book = getRepo().findWordbookById(wordbookId)
  if (!book || book.subject !== 'zh') {
    return entries
  }

  const drafts = entries.map((entry) => {
    const spelling = String(entry.spelling ?? '').trim()
    const reference = spelling
      ? getRepo().findZhReferenceContent(spelling)
      : null
    return enrichChineseImportEntry(entry, reference)
  })

  const missing = drafts
    .filter((d) => d.spelling && isPlaceholderMeaning(d.meaning))
    .map((d) => d.spelling)
  if (missing.length > 0) {
    const glosses = await glossEngine.fillMeanings(missing)
    for (const draft of drafts) {
      if (!isPlaceholderMeaning(draft.meaning)) {
        continue
      }
      const gloss = glosses.get(draft.spelling)
      if (gloss) {
        draft.meaning = gloss
      }
    }
  }

  return drafts
}

async function backfillMissingGlosses(wordbookId: number): Promise<void> {
  const db = getRepo()
  const book = db.findWordbookById(wordbookId)
  if (!book || book.origin !== 'custom' || book.subject !== 'zh') {
    return
  }
  const rows = db.listWordsByBook(wordbookId)
  const missing = rows
    .filter((row) => isPlaceholderMeaning(row.meaning))
    .map((row) => row.spelling)
  if (missing.length === 0) {
    return
  }
  const glosses = await glossEngine.fillMeanings(missing)
  if (glosses.size === 0) {
    return
  }
  for (const row of rows) {
    if (!isPlaceholderMeaning(row.meaning)) {
      continue
    }
    const gloss = glosses.get(row.spelling)
    if (!gloss) {
      continue
    }
    db.updateWordContent({
      wordbookId,
      spelling: row.spelling,
      entryKind: (row.entry_kind as 'char' | 'word' | null) ?? null,
      meaning: gloss,
    })
  }
}

function resolvePreloadPath(): string {
  const candidates = ['preload.js', 'preload.mjs', 'preload.cjs']
  for (const name of candidates) {
    const candidate = path.join(__dirname, name)
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return path.join(__dirname, 'preload.js')
}

function getRepo(): SqliteRepos {
  if (!repo) {
    throw new Error('Database is not initialized')
  }
  return repo
}

function toWord(row: {
  id: number
  wordbook_id: number
  spelling: string
  phonetic: string | null
  meaning: string
  grade: number | null
  term: number | null
  unit: number | null
  lesson: number | null
  unit_title: string | null
  entry_kind: string | null
}): Word {
  return {
    id: row.id,
    wordbookId: row.wordbook_id,
    spelling: row.spelling,
    phonetic: row.phonetic,
    meaning: row.meaning,
    grade: row.grade,
    term: row.term,
    unit: row.unit,
    lesson: row.lesson,
    unitTitle: row.unit_title,
    entryKind:
      row.entry_kind === 'char' || row.entry_kind === 'word'
        ? row.entry_kind
        : null,
  }
}

function toWordbook(row: {
  id: number
  name: string
  created_at: number
  word_count: number
  subject: string
  origin?: string
}): Wordbook {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    wordCount: row.word_count,
    subject: row.subject === 'zh' ? 'zh' : 'en',
    origin: row.origin === 'custom' ? 'custom' : 'seed',
  }
}

function toWrongWord(row: {
  word_id: number
  spelling: string
  phonetic: string | null
  meaning: string
  wrong_count: number
  last_wrong_at: number
  last_wrong_input: string | null
}): WrongWord {
  return {
    wordId: row.word_id,
    spelling: row.spelling,
    phonetic: row.phonetic,
    meaning: row.meaning,
    wrongCount: row.wrong_count,
    lastWrongAt: row.last_wrong_at,
    lastWrongInput: row.last_wrong_input,
  }
}

function toEnScript(row: {
  id: number
  title: string
  grade: number | null
  term: number | null
  unit: number | null
  lesson: number | null
  unit_title: string | null
  origin: string
  created_at: number
  line_count: number
}): EnScript {
  return {
    id: row.id,
    title: row.title,
    grade: row.grade,
    term: row.term,
    unit: row.unit,
    lesson: row.lesson,
    unitTitle: row.unit_title,
    origin: row.origin === 'custom' ? 'custom' : 'seed',
    createdAt: row.created_at,
    lineCount: row.line_count,
  }
}

function toEnScriptLine(row: {
  id: number
  script_id: number
  seq: number
  role: string
  text: string
  line_kind: string
  page_seq?: number | null
  bbox_json?: string | null
}): EnScriptLine {
  return {
    id: row.id,
    scriptId: row.script_id,
    seq: row.seq,
    role: row.role,
    text: row.text,
    lineKind: row.line_kind === 'narration' ? 'narration' : 'dialogue',
    pageSeq:
      row.page_seq == null || !Number.isFinite(Number(row.page_seq))
        ? null
        : Math.floor(Number(row.page_seq)),
    bbox: parseEnLineBBox(row.bbox_json),
  }
}

function parseEnLineBBox(
  raw: string | null | undefined,
): EnScriptLine['bbox'] {
  if (!raw) {
    return null
  }
  try {
    const parsed = JSON.parse(raw) as {
      x?: unknown
      y?: unknown
      w?: unknown
      h?: unknown
    }
    const x = Number(parsed.x)
    const y = Number(parsed.y)
    const w = Number(parsed.w)
    const h = Number(parsed.h)
    if (![x, y, w, h].every((n) => Number.isFinite(n)) || w <= 0 || h <= 0) {
      return null
    }
    return { x, y, w, h }
  } catch {
    return null
  }
}

function toEnScriptPage(row: {
  id: number
  script_id: number
  seq: number
  file_path: string
}): EnScriptPage {
  return {
    id: row.id,
    scriptId: row.script_id,
    seq: row.seq,
    filePath: row.file_path,
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 840,
    minHeight: 560,
    title: 'Learn Words',
    webPreferences: {
      preload: resolvePreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  kwsService.setWindow(mainWindow)

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
    if (process.env.LEARN_WORDS_DEVTOOLS === '1') {
      mainWindow.webContents.openDevTools({ mode: 'detach' })
    }
  } else {
    mainWindow.loadFile(path.join(process.env.DIST!, 'index.html'))
  }

  mainWindow.on('closed', () => {
    kwsService.setWindow(null)
    mainWindow = null
  })
}

async function ensureMicrophonePermission(): Promise<void> {
  if (process.platform !== 'darwin') {
    return
  }
  const status = systemPreferences.getMediaAccessStatus('microphone')
  if (status === 'granted') {
    return
  }
  await systemPreferences.askForMediaAccess('microphone')
}

function registerMediaPermissions(): void {
  const allowMedia = (permission: string): boolean =>
    permission === 'media' ||
    permission === 'microphone' ||
    permission === 'mediaKeySystem'

  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      callback(allowMedia(permission))
    },
  )

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission) => allowMedia(permission),
  )
}

function registerIpc(): void {
  ipcMain.handle(IpcChannels.seedEnsure, () => {
    return ensureSeedData(getRepo())
  })

  ipcMain.handle(
    IpcChannels.wordbookList,
    (_event: IpcMainInvokeEvent, subject?: 'en' | 'zh') => {
      return getRepo().listWordbooks(subject).map(toWordbook)
    },
  )

  ipcMain.handle(
    IpcChannels.wordbookCreate,
    (
      _event: IpcMainInvokeEvent,
      name: string,
      subject: 'en' | 'zh' = 'zh',
    ) => {
      if (subject !== 'zh') {
        throw new Error('当前仅支持新建语文自定义生字库')
      }
      const trimmed = String(name ?? '').trim()
      if (!trimmed) {
        throw new Error('词库名称不能为空')
      }
      try {
        const book = getRepo().createWordbook(
          trimmed,
          Date.now(),
          'zh',
          'custom',
        )
        return toWordbook({ ...book, word_count: 0 })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (/UNIQUE|unique/i.test(message)) {
          throw new Error('已存在同名词库')
        }
        throw error
      }
    },
  )

  ipcMain.handle(
    IpcChannels.wordbookDelete,
    (_event: IpcMainInvokeEvent, wordbookId: number) => {
      getRepo().deleteWordbook(wordbookId)
    },
  )

  ipcMain.handle(
    IpcChannels.wordListByBook,
    async (
      _event: IpcMainInvokeEvent,
      wordbookId: number,
      filter?: {
        grade?: number | null
        term?: number | null
        unit?: number | null
        lesson?: number | null
        entryKind?: 'char' | 'word' | null
      },
    ) => {
      const db = getRepo()
      db.backfillCustomZhMetadata(wordbookId)
      await backfillMissingGlosses(wordbookId)
      return db.listWordsByBook(wordbookId, filter ?? {}).map(toWord)
    },
  )

  ipcMain.handle(
    IpcChannels.wordImportBatch,
    async (
      _event: IpcMainInvokeEvent,
      wordbookId: number,
      entries: ImportWordEntry[],
    ) => {
      if (!Array.isArray(entries)) {
        throw new Error('导入数据格式无效')
      }
      const enriched = await enrichImportEntriesWithGloss(wordbookId, entries)
      return getRepo().importWords(wordbookId, enriched)
    },
  )

  ipcMain.handle(
    IpcChannels.wordListWrong,
    (_event: IpcMainInvokeEvent, subject?: 'en' | 'zh') => {
      return getRepo().listWrongReviewWords(subject).map(toWord)
    },
  )

  ipcMain.handle(
    IpcChannels.wrongWordRecord,
    (
      _event: IpcMainInvokeEvent,
      wordId: number,
      wrongInput: string | null = null,
    ) => {
      const normalized =
        wrongInput === null || wrongInput === undefined
          ? null
          : String(wrongInput).replace(/\s+/g, ' ').trim() || null
      return toWrongWord(
        getRepo().recordWrongWord(wordId, Date.now(), normalized),
      )
    },
  )

  ipcMain.handle(
    IpcChannels.wrongWordList,
    (_event: IpcMainInvokeEvent, subject?: 'en' | 'zh') => {
      return getRepo().listWrongWords(subject).map(toWrongWord)
    },
  )

  ipcMain.handle(
    IpcChannels.ocrRecognizeMarked,
    async (_event: IpcMainInvokeEvent, imageBase64: string) => {
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        throw new Error('请先选择图片')
      }
      if (imageBase64.length > 16_000_000) {
        throw new Error('图片过大，请压缩后再试')
      }
      try {
        return await ocrService.recognizeFromBase64(imageBase64)
      } catch (error) {
        const message =
          error instanceof Error ? error.message : '识别失败，请稍后重试'
        throw new Error(message)
      }
    },
  )

  ipcMain.handle(
    IpcChannels.ocrRecognizeEnDialogue,
    async (_event: IpcMainInvokeEvent, imageBase64List: string[]) => {
      if (!Array.isArray(imageBase64List) || imageBase64List.length === 0) {
        throw new Error('请先选择课页图片')
      }
      if (imageBase64List.length > 12) {
        throw new Error('一次最多导入 12 张课页')
      }
      for (const imageBase64 of imageBase64List) {
        if (!imageBase64 || typeof imageBase64 !== 'string') {
          throw new Error('图片数据无效')
        }
        if (imageBase64.length > 16_000_000) {
          throw new Error('图片过大，请压缩后再试')
        }
      }
      try {
        const buffers = imageBase64List.map((item) => {
          const trimmed = item.trim()
          const dataUrl =
            /^data:image\/[a-zA-Z0-9+.-]+;base64,(.+)$/s.exec(trimmed)
          const payload = dataUrl ? dataUrl[1]! : trimmed
          return Buffer.from(payload, 'base64')
        })
        const result =
          await enDialogueOcrService.recognizeFromBuffers(buffers)
        return {
          title: result.draft.title,
          lines: result.draft.lines,
          message: result.message,
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : '识别失败，请稍后重试'
        throw new Error(message)
      }
    },
  )

  ipcMain.handle(IpcChannels.enScriptList, () => {
    return getRepo().listEnScripts().map(toEnScript)
  })

  ipcMain.handle(
    IpcChannels.enScriptGet,
    (_event: IpcMainInvokeEvent, scriptId: number) => {
      const script = getRepo().findEnScriptById(scriptId)
      if (!script) {
        throw new Error('课文剧本不存在')
      }
      return {
        script: toEnScript(script),
        lines: getRepo().listEnLinesByScript(scriptId).map(toEnScriptLine),
        pages: getRepo().listEnPagesByScript(scriptId).map(toEnScriptPage),
      }
    },
  )

  ipcMain.handle(
    IpcChannels.enScriptImport,
    (_event: IpcMainInvokeEvent, input: EnScriptImportInput) => {
      if (!input || typeof input !== 'object') {
        throw new Error('导入数据格式无效')
      }
      return getRepo().importEnScript(input)
    },
  )

  ipcMain.handle(
    IpcChannels.enScriptDelete,
    (_event: IpcMainInvokeEvent, scriptId: number) => {
      getRepo().deleteEnScript(scriptId)
    },
  )

  ipcMain.handle(IpcChannels.enScriptClearAll, () => {
    const cleared = getRepo().clearAllCustomEnScripts()
    return { cleared }
  })

  ipcMain.handle(
    IpcChannels.enScriptGetPageDataUrl,
    (_event: IpcMainInvokeEvent, scriptId: number, pageId: number) => {
      const page = getRepo().findEnPageById(scriptId, pageId)
      if (!page) {
        throw new Error('课页不存在')
      }
      if (!fs.existsSync(page.file_path)) {
        throw new Error(`课页文件不存在：${page.file_path}`)
      }
      const ext = path.extname(page.file_path).toLowerCase().replace('.', '')
      const mime =
        ext === 'png'
          ? 'image/png'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
              ? 'image/gif'
              : 'image/jpeg'
      const buf = fs.readFileSync(page.file_path)
      return `data:${mime};base64,${buf.toString('base64')}`
    },
  )

  ipcMain.handle(
    IpcChannels.enScriptAttachPages,
    (
      _event: IpcMainInvokeEvent,
      scriptId: number,
      pagePaths: string[],
    ) => {
      if (!Array.isArray(pagePaths)) {
        throw new Error('课页路径无效')
      }
      const pageCount = getRepo().attachEnScriptPages(scriptId, pagePaths)
      return { pageCount }
    },
  )

  ipcMain.handle(
    IpcChannels.enScriptAttachPagesFromBook,
    async (
      _event: IpcMainInvokeEvent,
      scriptId: number,
      folderPath: string | null | undefined,
    ) => {
      const script = getRepo().findEnScriptById(scriptId)
      if (!script) {
        throw new Error('课文剧本不存在')
      }
      let target = typeof folderPath === 'string' ? folderPath.trim() : ''
      if (!target) {
        const dialogOpts = {
          title: '选择英语课本根目录以关联当前课页',
          properties: ['openDirectory' as const],
        }
        const picked = mainWindow
          ? await dialog.showOpenDialog(mainWindow, dialogOpts)
          : await dialog.showOpenDialog(dialogOpts)
        if (picked.canceled || picked.filePaths.length === 0) {
          throw new Error('已取消选择目录')
        }
        target = picked.filePaths[0]!
      }
      const files = listEnBookImageFiles(target)
      const plans = planEnBookLessons(files)
      const pagePaths = findLessonPagePaths(plans, script.unit, script.lesson)
      if (pagePaths.length === 0) {
        throw new Error(
          `在目录中未找到 Unit ${script.unit} / Lesson ${script.lesson} 的课页`,
        )
      }
      const pageCount = getRepo().attachEnScriptPages(scriptId, pagePaths)
      return { pageCount }
    },
  )

  ipcMain.handle(
    IpcChannels.enScriptImportBook,
    async (
      event: IpcMainInvokeEvent,
      folderPath: string | null | undefined,
    ) => {
      let target = typeof folderPath === 'string' ? folderPath.trim() : ''
      if (!target) {
        const dialogOpts = {
          title: '选择英语课本根目录（含 Unit / Lesson）',
          properties: ['openDirectory' as const],
        }
        const picked = mainWindow
          ? await dialog.showOpenDialog(mainWindow, dialogOpts)
          : await dialog.showOpenDialog(dialogOpts)
        if (picked.canceled || picked.filePaths.length === 0) {
          throw new Error('已取消选择目录')
        }
        target = picked.filePaths[0]!
      }
      if (!fs.existsSync(target)) {
        throw new Error('目录不存在')
      }

      const importer = new EnBookImportService(getRepo())
      try {
        return await importer.importFromFolder(target, (progress) => {
          event.sender.send(IpcChannels.enScriptImportBookProgress, progress)
        })
      } catch (error) {
        const message =
          error instanceof Error ? error.message : '整本导入失败'
        event.sender.send(IpcChannels.enScriptImportBookProgress, {
          phase: 'error',
          current: 0,
          total: 0,
          title: '',
          message,
          imported: 0,
          skipped: 0,
          failed: 0,
        })
        throw new Error(message)
      }
    },
  )

  ipcMain.handle(IpcChannels.speechStart, async () => {
    return kwsService.startListening()
  })

  ipcMain.handle(IpcChannels.speechStop, () => {
    kwsService.stopListening()
  })

  ipcMain.handle(
    IpcChannels.speechSetMuted,
    (_event: IpcMainInvokeEvent, muted: boolean) => {
      kwsService.setMuted(muted)
    },
  )

  ipcMain.handle(IpcChannels.speechReset, () => {
    kwsService.resetStream()
  })

  ipcMain.on(
    IpcChannels.speechAudioChunk,
    (
      _event: IpcMainEvent,
      payload: { sampleRate: number; pcmBase64?: string; samples?: number[] },
    ) => {
      if (payload?.pcmBase64) {
        kwsService.pushAudio(payload.sampleRate || 16000, payload.pcmBase64)
        return
      }
      if (payload?.samples?.length) {
        const floats = Float32Array.from(payload.samples)
        const int16 = new Int16Array(floats.length)
        for (let i = 0; i < floats.length; i += 1) {
          const s = Math.max(-1, Math.min(1, floats[i]!))
          int16[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
        }
        const pcmBase64 = Buffer.from(int16.buffer).toString('base64')
        kwsService.pushAudio(payload.sampleRate || 16000, pcmBase64)
      }
    },
  )
}

app.whenReady().then(async () => {
  registerMediaPermissions()
  await ensureMicrophonePermission()

  const userData = app.getPath('userData')
  repo = new SqliteRepos(path.join(userData, 'learn-words.sqlite'))
  ensureSeedData(repo)
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  kwsService.dispose()
  repo?.close()
  repo = null
})

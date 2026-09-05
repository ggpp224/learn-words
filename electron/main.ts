import {
  app,
  BrowserWindow,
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
import { IpcChannels } from '../src/shared/ipc'
import type { Word, Wordbook, WrongWord } from '../src/shared/ipc'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.DIST_ELECTRON = path.join(__dirname)
process.env.DIST = path.join(__dirname, '../dist')
process.env.VITE_PUBLIC = process.env.VITE_DEV_SERVER_URL
  ? path.join(__dirname, '../public')
  : process.env.DIST

let mainWindow: BrowserWindow | null = null
let repo: SqliteRepos | null = null
const kwsService = new LocalKwsService()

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
}): Wordbook {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    wordCount: row.word_count,
    subject: row.subject === 'zh' ? 'zh' : 'en',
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
    IpcChannels.wordListByBook,
    (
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
      return getRepo().listWordsByBook(wordbookId, filter ?? {}).map(toWord)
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
      // Legacy fallback (should not be used).
      if (payload?.samples?.length) {
        // Convert float array to pcm base64 in main if old clients send it.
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

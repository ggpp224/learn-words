/** Shared IPC contracts between main and renderer. */

export type Subject = 'en' | 'zh'
export type EntryKind = 'char' | 'word'
export type WordbookOrigin = 'seed' | 'custom'
export type MarkType = 'circle' | 'underline' | 'manual'
export type EnLineKind = 'dialogue' | 'narration'

export interface Word {
  id: number
  wordbookId: number
  spelling: string
  phonetic: string | null
  meaning: string
  grade: number | null
  term: number | null
  unit: number | null
  lesson: number | null
  unitTitle: string | null
  entryKind: EntryKind | null
}

export interface WordListFilter {
  grade?: number | null
  term?: number | null
  unit?: number | null
  lesson?: number | null
  entryKind?: EntryKind | null
}

export interface Wordbook {
  id: number
  name: string
  createdAt: number
  wordCount: number
  subject: Subject
  origin: WordbookOrigin
}

export interface WrongWord {
  wordId: number
  spelling: string
  phonetic: string | null
  meaning: string
  wrongCount: number
  lastWrongAt: number
  /** Last typed wrong spelling; null when marked as unknown. */
  lastWrongInput: string | null
}

export interface ImportWordEntry {
  spelling: string
  phonetic?: string | null
  meaning?: string | null
  entryKind?: EntryKind | null
}

export interface OcrCandidate {
  spelling: string
  entryKind: EntryKind
  confidence: number
  markType: MarkType
  bbox?: { x: number; y: number; width: number; height: number }
}

export interface RecognizeMarkedTextResult {
  candidates: OcrCandidate[]
  markCount: number
  /** Full-page OCR text for manual 划选. */
  fullText: string
  message?: string
}

/** Normalized bbox relative to the lesson page image (0–1). */
export interface EnLineBBox {
  x: number
  y: number
  w: number
  h: number
}

export interface EnScriptLine {
  id: number
  scriptId: number
  seq: number
  role: string
  text: string
  lineKind: EnLineKind
  /** 0-based page index within the script's pages. */
  pageSeq: number | null
  bbox: EnLineBBox | null
}

export interface EnScript {
  id: number
  title: string
  grade: number | null
  term: number | null
  unit: number | null
  lesson: number | null
  unitTitle: string | null
  origin: WordbookOrigin
  createdAt: number
  lineCount: number
}

export interface EnScriptImportLine {
  role: string
  text: string
  lineKind?: EnLineKind
  pageSeq?: number | null
  bbox?: EnLineBBox | null
}

export interface EnScriptImportInput {
  title: string
  grade?: number | null
  term?: number | null
  unit?: number | null
  lesson?: number | null
  unitTitle?: string | null
  lines: EnScriptImportLine[]
  pagePaths?: string[] | null
}

export interface EnScriptPage {
  id: number
  scriptId: number
  seq: number
  filePath: string
}

export interface RecognizeEnDialogueResult {
  title: string
  lines: EnScriptImportLine[]
  message?: string
}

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

export type LocalSpeechStatus =
  | 'idle'
  | 'listening'
  | 'unsupported'
  | 'denied'
  | 'error'

export const IpcChannels = {
  wordbookList: 'wordbook:list',
  wordbookCreate: 'wordbook:create',
  wordbookDelete: 'wordbook:delete',
  wordListByBook: 'word:listByBook',
  wordImportBatch: 'word:importBatch',
  wordListWrong: 'word:listWrong',
  wrongWordRecord: 'wrongWord:record',
  wrongWordList: 'wrongWord:list',
  seedEnsure: 'seed:ensure',
  ocrRecognizeMarked: 'ocr:recognizeMarked',
  ocrRecognizeEnDialogue: 'ocr:recognizeEnDialogue',
  enScriptList: 'enScript:list',
  enScriptGet: 'enScript:get',
  enScriptImport: 'enScript:import',
  enScriptDelete: 'enScript:delete',
  enScriptClearAll: 'enScript:clearAll',
  enScriptImportBook: 'enScript:importBook',
  enScriptImportBookProgress: 'enScript:importBookProgress',
  enScriptGetPageDataUrl: 'enScript:getPageDataUrl',
  enScriptAttachPages: 'enScript:attachPages',
  enScriptAttachPagesFromBook: 'enScript:attachPagesFromBook',
  speechStart: 'speech:start',
  speechStop: 'speech:stop',
  speechAudioChunk: 'speech:audioChunk',
  speechSetMuted: 'speech:setMuted',
  speechReset: 'speech:reset',
  speechKeyword: 'speech:keyword',
  speechTranscript: 'speech:transcript',
  speechStatus: 'speech:status',
  speechAudioStats: 'speech:audioStats',
} as const

export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels]

export interface LearnWordsApi {
  listWordbooks(subject?: Subject): Promise<Wordbook[]>
  createWordbook(name: string, subject?: Subject): Promise<Wordbook>
  deleteWordbook(wordbookId: number): Promise<void>
  listWordsByBook(
    wordbookId: number,
    filter?: WordListFilter,
  ): Promise<Word[]>
  importWords(
    wordbookId: number,
    entries: ImportWordEntry[],
  ): Promise<{ imported: number; skipped: number }>
  listWrongReviewWords(subject?: Subject): Promise<Word[]>
  recordWrongWord(
    wordId: number,
    wrongInput?: string | null,
  ): Promise<WrongWord>
  listWrongWords(subject?: Subject): Promise<WrongWord[]>
  ensureSeedData(): Promise<{ seeded: boolean; wordbookId: number }>
  recognizeMarkedText(
    imageBase64: string,
  ): Promise<RecognizeMarkedTextResult>
  recognizeEnDialogue(
    imageBase64List: string[],
  ): Promise<RecognizeEnDialogueResult>
  listEnScripts(): Promise<EnScript[]>
  getEnScript(
    scriptId: number,
  ): Promise<{ script: EnScript; lines: EnScriptLine[]; pages: EnScriptPage[] }>
  importEnScript(
    input: EnScriptImportInput,
  ): Promise<{ scriptId: number; lineCount: number; pageCount: number }>
  deleteEnScript(scriptId: number): Promise<void>
  clearAllEnScripts(): Promise<{ cleared: number }>
  importEnBookFromFolder(
    folderPath?: string | null,
  ): Promise<EnBookImportResult>
  onEnBookImportProgress(
    handler: (progress: EnBookImportProgress) => void,
  ): () => void
  getEnScriptPageDataUrl(
    scriptId: number,
    pageId: number,
  ): Promise<string>
  attachEnScriptPages(
    scriptId: number,
    pagePaths: string[],
  ): Promise<{ pageCount: number }>
  attachEnScriptPagesFromBook(
    scriptId: number,
    folderPath?: string | null,
  ): Promise<{ pageCount: number }>
  startLocalSpeech(): Promise<{ ok: boolean; message?: string }>
  stopLocalSpeech(): Promise<void>
  sendAudioChunk(sampleRate: number, pcmBase64: string): void
  setSpeechMuted(muted: boolean): Promise<void>
  resetSpeechStream(): Promise<void>
  onSpeechKeyword(handler: (keyword: string) => void): () => void
  onSpeechTranscript(
    handler: (payload: { text: string; final: boolean }) => void,
  ): () => void
  onSpeechStatus(
    handler: (payload: { status: LocalSpeechStatus; message?: string }) => void,
  ): () => void
  onSpeechAudioStats(
    handler: (payload: { chunks: number; samples: number }) => void,
  ): () => void
}

declare global {
  interface Window {
    learnWords: LearnWordsApi
  }
}

export {}

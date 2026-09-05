/** Shared IPC contracts between main and renderer. */

export type Subject = 'en' | 'zh'
export type EntryKind = 'char' | 'word'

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

export type LocalSpeechStatus =
  | 'idle'
  | 'listening'
  | 'unsupported'
  | 'denied'
  | 'error'

export const IpcChannels = {
  wordbookList: 'wordbook:list',
  wordListByBook: 'word:listByBook',
  wordListWrong: 'word:listWrong',
  wrongWordRecord: 'wrongWord:record',
  wrongWordList: 'wrongWord:list',
  seedEnsure: 'seed:ensure',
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
  listWordsByBook(
    wordbookId: number,
    filter?: WordListFilter,
  ): Promise<Word[]>
  listWrongReviewWords(subject?: Subject): Promise<Word[]>
  recordWrongWord(
    wordId: number,
    wrongInput?: string | null,
  ): Promise<WrongWord>
  listWrongWords(subject?: Subject): Promise<WrongWord[]>
  ensureSeedData(): Promise<{ seeded: boolean; wordbookId: number }>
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

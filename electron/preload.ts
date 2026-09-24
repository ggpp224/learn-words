import { contextBridge, ipcRenderer } from 'electron'
import {
  IpcChannels,
  type EnBookImportProgress,
  type EnScriptImportInput,
  type ImportWordEntry,
  type LearnWordsApi,
  type LocalSpeechStatus,
  type Subject,
} from '../src/shared/ipc'

const api: LearnWordsApi = {
  listWordbooks: (subject) =>
    ipcRenderer.invoke(IpcChannels.wordbookList, subject),
  createWordbook: (name, subject) =>
    ipcRenderer.invoke(IpcChannels.wordbookCreate, name, subject ?? 'zh'),
  deleteWordbook: (wordbookId) =>
    ipcRenderer.invoke(IpcChannels.wordbookDelete, wordbookId),
  listWordsByBook: (wordbookId, filter) =>
    ipcRenderer.invoke(IpcChannels.wordListByBook, wordbookId, filter),
  importWords: (wordbookId, entries: ImportWordEntry[]) =>
    ipcRenderer.invoke(IpcChannels.wordImportBatch, wordbookId, entries),
  listWrongReviewWords: (subject) =>
    ipcRenderer.invoke(IpcChannels.wordListWrong, subject),
  recordWrongWord: (wordId, wrongInput) =>
    ipcRenderer.invoke(IpcChannels.wrongWordRecord, wordId, wrongInput ?? null),
  listWrongWords: (subject) =>
    ipcRenderer.invoke(IpcChannels.wrongWordList, subject),
  ensureSeedData: () => ipcRenderer.invoke(IpcChannels.seedEnsure),
  recognizeMarkedText: (imageBase64) =>
    ipcRenderer.invoke(IpcChannels.ocrRecognizeMarked, imageBase64),
  recognizeEnDialogue: (imageBase64List) =>
    ipcRenderer.invoke(IpcChannels.ocrRecognizeEnDialogue, imageBase64List),
  listEnScripts: () => ipcRenderer.invoke(IpcChannels.enScriptList),
  getEnScript: (scriptId) =>
    ipcRenderer.invoke(IpcChannels.enScriptGet, scriptId),
  importEnScript: (input: EnScriptImportInput) =>
    ipcRenderer.invoke(IpcChannels.enScriptImport, input),
  deleteEnScript: (scriptId) =>
    ipcRenderer.invoke(IpcChannels.enScriptDelete, scriptId),
  clearAllEnScripts: () => ipcRenderer.invoke(IpcChannels.enScriptClearAll),
  importEnBookFromFolder: (folderPath) =>
    ipcRenderer.invoke(IpcChannels.enScriptImportBook, folderPath ?? null),
  onEnBookImportProgress: (handler) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: EnBookImportProgress,
    ) => {
      handler(payload)
    }
    ipcRenderer.on(IpcChannels.enScriptImportBookProgress, listener)
    return () => {
      ipcRenderer.removeListener(
        IpcChannels.enScriptImportBookProgress,
        listener,
      )
    }
  },
  getEnScriptPageDataUrl: (scriptId, pageId) =>
    ipcRenderer.invoke(IpcChannels.enScriptGetPageDataUrl, scriptId, pageId),
  attachEnScriptPages: (scriptId, pagePaths) =>
    ipcRenderer.invoke(IpcChannels.enScriptAttachPages, scriptId, pagePaths),
  attachEnScriptPagesFromBook: (scriptId, folderPath) =>
    ipcRenderer.invoke(
      IpcChannels.enScriptAttachPagesFromBook,
      scriptId,
      folderPath ?? null,
    ),
  startLocalSpeech: () => ipcRenderer.invoke(IpcChannels.speechStart),
  stopLocalSpeech: () => ipcRenderer.invoke(IpcChannels.speechStop),
  sendAudioChunk: (sampleRate, pcmBase64) => {
    ipcRenderer.send(IpcChannels.speechAudioChunk, { sampleRate, pcmBase64 })
  },
  setSpeechMuted: (muted) =>
    ipcRenderer.invoke(IpcChannels.speechSetMuted, muted),
  resetSpeechStream: () => ipcRenderer.invoke(IpcChannels.speechReset),
  onSpeechKeyword: (handler) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { keyword: string },
    ) => {
      handler(payload.keyword)
    }
    ipcRenderer.on(IpcChannels.speechKeyword, listener)
    return () => {
      ipcRenderer.removeListener(IpcChannels.speechKeyword, listener)
    }
  },
  onSpeechTranscript: (handler) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { text: string; final: boolean },
    ) => {
      handler(payload)
    }
    ipcRenderer.on(IpcChannels.speechTranscript, listener)
    return () => {
      ipcRenderer.removeListener(IpcChannels.speechTranscript, listener)
    }
  },
  onSpeechStatus: (handler) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { status: LocalSpeechStatus; message?: string },
    ) => {
      handler(payload)
    }
    ipcRenderer.on(IpcChannels.speechStatus, listener)
    return () => {
      ipcRenderer.removeListener(IpcChannels.speechStatus, listener)
    }
  },
  onSpeechAudioStats: (handler) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { chunks: number; samples: number },
    ) => {
      handler(payload)
    }
    ipcRenderer.on(IpcChannels.speechAudioStats, listener)
    return () => {
      ipcRenderer.removeListener(IpcChannels.speechAudioStats, listener)
    }
  },
}

contextBridge.exposeInMainWorld('learnWords', api)

export type { Subject }

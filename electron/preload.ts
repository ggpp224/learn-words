import { contextBridge, ipcRenderer } from 'electron'
import {
  IpcChannels,
  type LearnWordsApi,
  type LocalSpeechStatus,
} from '../src/shared/ipc'

const api: LearnWordsApi = {
  listWordbooks: (subject) =>
    ipcRenderer.invoke(IpcChannels.wordbookList, subject),
  listWordsByBook: (wordbookId, filter) =>
    ipcRenderer.invoke(IpcChannels.wordListByBook, wordbookId, filter),
  listWrongReviewWords: (subject) =>
    ipcRenderer.invoke(IpcChannels.wordListWrong, subject),
  recordWrongWord: (wordId, wrongInput) =>
    ipcRenderer.invoke(IpcChannels.wrongWordRecord, wordId, wrongInput ?? null),
  listWrongWords: (subject) =>
    ipcRenderer.invoke(IpcChannels.wrongWordList, subject),
  ensureSeedData: () => ipcRenderer.invoke(IpcChannels.seedEnsure),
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

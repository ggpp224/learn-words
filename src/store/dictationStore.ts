import { create } from 'zustand'
import {
  DictationSession,
  type DictationSessionState,
  type SessionWord,
} from '@/domain/DictationSession'
import { VoiceCommandParser } from '@/domain/VoiceCommandParser'
import type { Subject, WordListFilter } from '@/shared/ipc'
import { planDictationSpeech } from '@/domain/SpeakContentScope'
import { prefsForDictationUtterance } from '@/domain/TtsVoicePrefs'
import { BrowserTtsAdapter } from '@/infrastructure/tts/BrowserTtsAdapter'
import { useTtsSettingsStore } from '@/store/ttsSettingsStore'
import {
  LocalKwsRecognizerAdapter,
  type SpeechRecognizerStatus,
} from '@/infrastructure/speech/LocalKwsRecognizerAdapter'

const tts = new BrowserTtsAdapter()
let lastVoiceCommandAt = 0
/** Armed only after TTS + cooldown; prevents speaker-echo false triggers. */
let voiceArmed = false
const TTS_COOLDOWN_MS = 1200
const VOICE_DEBOUNCE_MS = 2000

type SessionMode = 'wordbook' | 'wrong'

interface DictationStoreState {
  subject: Subject
  session: DictationSessionState
  answer: string
  showMeaning: boolean
  mode: SessionMode
  speechStatus: SpeechRecognizerStatus
  speechHint: string | null
  feedback: string | null
  /** Latest ASR text for on-screen debug (updates on every partial). */
  lastHeardRaw: string | null
  lastHeardAt: number | null
  lastHeardIsCommand: boolean
  lastHeardIsFinal: boolean
  heardLog: Array<{ text: string; at: number; final: boolean; isCommand: boolean }>
  micLevel: number
  audioChunksSent: number
  audioChunksAcked: number
  micMuted: boolean
  busy: boolean
  recognizer: LocalKwsRecognizerAdapter | null
  setSubject: (subject: Subject) => void
  setAnswer: (value: string) => void
  setShowMeaning: (value: boolean) => void
  startFromWordbook: (
    wordbookId: number,
    filter?: WordListFilter,
  ) => Promise<void>
  startFromWrongBook: () => Promise<void>
  submitAnswer: () => Promise<void>
  markUnknown: () => Promise<void>
  skipToNext: (reason?: string) => Promise<void>
  skipToPrevious: (reason?: string) => Promise<void>
  replay: (reason?: string) => Promise<void>
  stop: () => void
  handleVoiceTranscript: (
    text: string,
    meta: { isFinal: boolean; isCommand: boolean; raw: string },
  ) => void
}

function speechHintFor(status: SpeechRecognizerStatus): string | null {
  switch (status) {
    case 'unsupported':
      return '本地 ASR 模型未就绪（npm run models:download）。请用按钮「下一个」'
    case 'denied':
      return '未获得麦克风权限。请用按钮「下一个」'
    case 'error':
      return '本地语音识别异常。请用按钮「下一个」'
    case 'listening':
      return '整句识别中：说完一句后出字；「好了/下一个」切下一词，「上一个/上个」切上一词，「重读/再读一遍」重读'
    case 'idle':
      return '朗读结束后会开始听口令；也可点「上一个 / 下一个」'
    default:
      return null
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function speakCurrent(
  get: () => DictationStoreState,
  set: (
    partial:
      | Partial<DictationStoreState>
      | ((state: DictationStoreState) => Partial<DictationStoreState>),
  ) => void,
): Promise<void> {
  const current = get().session.current
  if (!current) {
    return
  }
  voiceArmed = false
  get().recognizer?.setMuted(true)
  try {
    const subject = get().subject
    const prefs = useTtsSettingsStore.getState().prefsFor(subject)
    const utterances = planDictationSpeech({
      subject,
      spelling: current.spelling,
      meaning: current.meaning,
      scope: prefs.speakScope,
    })
    if (utterances.length === 0) {
      set({ feedback: '当前朗读范围无可读内容' })
    } else {
      for (let i = 0; i < utterances.length; i += 1) {
        const utterance = utterances[i]!
        if (i > 0) {
          await delay(220)
        }
        await tts.speak(utterance.text, utterance.lang, {
          prefs: prefsForDictationUtterance(
            subject,
            utterance.lang,
            prefs,
          ),
          keepPunctuation: utterance.keepPunctuation,
          cancelPrevious: i === 0,
        })
      }
    }
    const next = DictationSession.reduce(get().session, { type: 'ttsFinished' })
    set({ session: next })
  } catch {
    const next = DictationSession.reduce(get().session, { type: 'ttsFinished' })
    set({
      session: next,
      feedback: '朗读失败，请手动输入拼写或点击重读',
    })
  } finally {
    await delay(TTS_COOLDOWN_MS)
    try {
      await window.learnWords.resetSpeechStream()
    } catch {
      // ignore
    }
    get().recognizer?.setMuted(false)
    voiceArmed = true
    const recognizer = get().recognizer
    if (recognizer) {
      set({
        speechStatus: 'listening',
        speechHint: speechHintFor('listening'),
        // Clear stale command so debug panel shows the next utterance, not the last one.
        lastHeardRaw: null,
        lastHeardAt: null,
        lastHeardIsCommand: false,
        lastHeardIsFinal: false,
      })
    }
  }
}

function ensureRecognizer(
  get: () => DictationStoreState,
  set: (
    partial:
      | Partial<DictationStoreState>
      | ((state: DictationStoreState) => Partial<DictationStoreState>),
  ) => void,
): LocalKwsRecognizerAdapter {
  const existing = get().recognizer
  if (existing) {
    return existing
  }
  const recognizer = new LocalKwsRecognizerAdapter(
    (text, meta) => {
      get().handleVoiceTranscript(text, meta)
    },
    (status) => {
      set({ speechStatus: status, speechHint: speechHintFor(status) })
    },
    (info) => {
      set({
        micLevel: info.micLevel,
        audioChunksSent: info.chunksSent,
        audioChunksAcked: info.chunksAcked,
        micMuted: info.muted,
      })
    },
  )
  set({ recognizer })
  return recognizer
}

async function beginSession(
  words: SessionWord[],
  mode: SessionMode,
  get: () => DictationStoreState,
  set: (
    partial:
      | Partial<DictationStoreState>
      | ((state: DictationStoreState) => Partial<DictationStoreState>),
  ) => void,
): Promise<void> {
  tts.cancel()
  voiceArmed = false
  get().recognizer?.stop()

  const session = DictationSession.reduce(DictationSession.createInitialState(), {
    type: 'start',
    words,
  })
  set({
    session,
    mode,
    answer: '',
    feedback: null,
    busy: false,
    lastHeardRaw: null,
    lastHeardAt: null,
    lastHeardIsCommand: false,
    lastHeardIsFinal: false,
    heardLog: [],
    micLevel: 0,
    audioChunksSent: 0,
    audioChunksAcked: 0,
    micMuted: true,
  })

  if (session.finished || !session.current) {
    set({ feedback: mode === 'wrong' ? '错词本为空' : '词库为空' })
    return
  }

  const recognizer = ensureRecognizer(get, set)
  await recognizer.start()
  set({
    speechStatus: recognizer.status,
    speechHint: speechHintFor(recognizer.status),
  })
  // Let React paint the dictation page before TTS starts.
  await delay(50)
  await speakCurrent(get, set)
}

export const useDictationStore = create<DictationStoreState>((set, get) => ({
  subject: 'en',
  session: DictationSession.createInitialState(),
  answer: '',
  showMeaning: true,
  mode: 'wordbook',
  speechStatus: 'idle',
  speechHint: null,
  feedback: null,
  lastHeardRaw: null,
  lastHeardAt: null,
  lastHeardIsCommand: false,
  lastHeardIsFinal: false,
  heardLog: [],
  micLevel: 0,
  audioChunksSent: 0,
  audioChunksAcked: 0,
  micMuted: true,
  busy: false,
  recognizer: null,

  setSubject(subject) {
    set({ subject })
  },

  setAnswer(value) {
    set({ answer: value })
  },

  setShowMeaning(value) {
    set({ showMeaning: value })
  },

  async startFromWordbook(wordbookId, filter) {
    const words = await window.learnWords.listWordsByBook(wordbookId, filter)
    const shuffled = [...words].sort(() => Math.random() - 0.5)
    await beginSession(shuffled, 'wordbook', get, set)
  },

  async startFromWrongBook() {
    const words = await window.learnWords.listWrongReviewWords(get().subject)
    await beginSession(words, 'wrong', get, set)
  },

  async submitAnswer() {
    const { session, answer, busy } = get()
    if (busy || session.phase !== 'awaitingAnswer' || !session.current) {
      return
    }
    set({ busy: true })
    const submittedAnswer = answer
    const judged = DictationSession.reduce(session, {
      type: 'submit',
      answer,
    })
    set({ session: judged, answer: '', busy: false })

    if (judged.lastResult === 'incorrect' && judged.current) {
      await window.learnWords.recordWrongWord(
        judged.current.id,
        submittedAnswer,
      )
      set({
        feedback: `错误，正确答案：${judged.current.spelling}。说「好了/下一个」或点按钮继续`,
      })
    } else {
      set({ feedback: '正确。说「好了/下一个」或「上一个」切词，或点按钮继续' })
    }
  },

  async markUnknown() {
    const { session, busy } = get()
    if (
      busy ||
      (session.phase !== 'awaitingAnswer' &&
        session.phase !== 'speaking' &&
        session.phase !== 'judging') ||
      !session.current
    ) {
      return
    }
    set({ busy: true })
    const wordId = session.current.id
    const spelling = session.current.spelling
    const judged = DictationSession.reduce(session, { type: 'markUnknown' })
    set({
      session: judged,
      feedback: `已记入错词本：${spelling}`,
    })
    await window.learnWords.recordWrongWord(wordId, null)
    set({ busy: false })
    await get().skipToNext('不会：下一个')
  },

  async skipToNext(reason = '已跳过') {
    const { session, busy } = get()
    if (
      busy ||
      (session.phase !== 'awaitingAnswer' &&
        session.phase !== 'speaking' &&
        session.phase !== 'judging') ||
      !session.current
    ) {
      return
    }
    voiceArmed = false
    set({ busy: true, feedback: reason })
    tts.cancel()
    get().recognizer?.setMuted(true)
    const next = DictationSession.reduce(session, { type: 'skipByVoice' })
    set({ session: next, answer: '', busy: false, feedback: reason })
    if (!next.finished && next.current) {
      await speakCurrent(get, set)
    } else {
      get().recognizer?.stop()
      set({ feedback: '本轮默写结束' })
    }
  },

  async skipToPrevious(reason = '已回到上一个') {
    const { session, busy } = get()
    if (
      busy ||
      (session.phase !== 'awaitingAnswer' &&
        session.phase !== 'speaking' &&
        session.phase !== 'judging') ||
      !session.current
    ) {
      return
    }
    if (session.currentIndex <= 0) {
      set({ feedback: '已是第一个' })
      return
    }
    voiceArmed = false
    set({ busy: true, feedback: reason })
    tts.cancel()
    get().recognizer?.setMuted(true)
    const prev = DictationSession.reduce(session, { type: 'goPrevious' })
    set({ session: prev, answer: '', busy: false, feedback: reason })
    if (prev.current) {
      await speakCurrent(get, set)
    }
  },

  async replay(reason?: string) {
    const { session } = get()
    if (!session.current) {
      return
    }
    voiceArmed = false
    const speaking = {
      ...session,
      phase: 'speaking' as const,
    }
    set({ session: speaking, feedback: reason ?? null })
    await speakCurrent(get, set)
  },

  stop() {
    tts.cancel()
    voiceArmed = false
    get().recognizer?.stop()
    set({
      session: DictationSession.reduce(get().session, { type: 'stop' }),
      answer: '',
      feedback: null,
      busy: false,
      speechStatus: 'idle',
      speechHint: null,
      lastHeardRaw: null,
      lastHeardAt: null,
      lastHeardIsCommand: false,
      lastHeardIsFinal: false,
      heardLog: [],
      micLevel: 0,
      audioChunksSent: 0,
      audioChunksAcked: 0,
      micMuted: true,
    })
  },

  handleVoiceTranscript(text, meta) {
    const raw = meta.raw || text
    const prev = get().heardLog
    const nextLog =
      meta.isFinal || prev.length === 0 || prev[0]?.text !== raw
        ? [
            {
              text: raw,
              at: Date.now(),
              final: meta.isFinal,
              isCommand: meta.isCommand,
            },
            ...prev,
          ].slice(0, 12)
        : [
            {
              text: raw,
              at: Date.now(),
              final: meta.isFinal,
              isCommand: meta.isCommand,
            },
            ...prev.slice(1),
          ].slice(0, 12)

    set({
      lastHeardRaw: raw,
      lastHeardAt: Date.now(),
      lastHeardIsCommand: meta.isCommand,
      lastHeardIsFinal: meta.isFinal,
      heardLog: nextLog,
    })

    const { session, busy } = get()
    if (busy || !voiceArmed || session.phase === 'speaking') {
      return
    }
    if (session.phase !== 'awaitingAnswer' && session.phase !== 'judging') {
      return
    }
    // Only advance on finalized command (exact / fuzzy / alias).
    if (!meta.isFinal || !meta.isCommand) {
      return
    }
    const command = VoiceCommandParser.parse(text)
    if (!command) {
      return
    }
    const now = Date.now()
    if (now - lastVoiceCommandAt < VOICE_DEBOUNCE_MS) {
      return
    }
    lastVoiceCommandAt = now
    if (command === 'replay') {
      void get().replay(`语音口令：${raw}`)
      return
    }
    if (command === 'previous') {
      void get().skipToPrevious(`语音口令：${raw}`)
      return
    }
    void get().skipToNext(`语音口令：${raw}`)
  },
}))

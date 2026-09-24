import { useEffect, useMemo, useRef, useState } from 'react'
import { useEnScriptStore } from '@/store/enScriptStore'
import { useTtsSettingsStore } from '@/store/ttsSettingsStore'
import { BrowserTtsAdapter } from '@/infrastructure/tts/BrowserTtsAdapter'
import { EnglishUtteranceCapture } from '@/infrastructure/speech/EnglishUtteranceCapture'
import {
  listDialogueRoles,
  ScriptedDialogueSession,
} from '@/domain/ScriptedDialogueSession'
import {
  scoreEnglishShadow,
  type EnglishShadowScore,
} from '@/domain/EnglishShadowScorer'
import { prefsForDictationUtterance } from '@/domain/TtsVoicePrefs'
import { EnScriptLibrary } from '@/views/EnScriptLibrary'

const tts = new BrowserTtsAdapter()

type LessonMode = 'tapread' | 'shadow' | 'dialogue'

const PAGE_ZOOM_MIN = 0.75
const PAGE_ZOOM_MAX = 2.5
const PAGE_ZOOM_STEP = 0.25

function clampPageZoom(value: number): number {
  const stepped = Math.round(value / PAGE_ZOOM_STEP) * PAGE_ZOOM_STEP
  return Math.min(PAGE_ZOOM_MAX, Math.max(PAGE_ZOOM_MIN, Number(stepped.toFixed(2))))
}

/**
 * One English lesson hub: 点读(朗读) / 跟读 / 对话 — same import, same library.
 * 点读：课页预览 + 列表点选朗读（不做点图热区）。
 */
export function EnLessonPage() {
  const selectedId = useEnScriptStore((s) => s.selectedId)
  const lines = useEnScriptStore((s) => s.lines)
  const pages = useEnScriptStore((s) => s.pages)
  const loading = useEnScriptStore((s) => s.loading)
  const error = useEnScriptStore((s) => s.error)
  const load = useEnScriptStore((s) => s.load)
  const attachPagesFromBook = useEnScriptStore((s) => s.attachPagesFromBook)

  const prefs = useTtsSettingsStore((s) => s.bySubject.en)
  const [mode, setMode] = useState<LessonMode>('tapread')

  // Shared page preview (点读 & 跟读)
  const [pageIndex, setPageIndex] = useState(0)
  const [pageUrl, setPageUrl] = useState<string | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)
  const [attaching, setAttaching] = useState(false)
  const [pageZoom, setPageZoom] = useState(1)

  // Tap-read
  const [activeLineId, setActiveLineId] = useState<number | null>(null)
  const [tapStatus, setTapStatus] = useState<string | null>(null)

  // Shadow
  const [shadowIndex, setShadowIndex] = useState(0)
  const [shadowHeard, setShadowHeard] = useState('')
  const [shadowPartial, setShadowPartial] = useState('')
  const [shadowScore, setShadowScore] = useState<EnglishShadowScore | null>(
    null,
  )
  const [shadowListening, setShadowListening] = useState(false)
  const [shadowStatus, setShadowStatus] = useState<string | null>(null)
  const shadowCaptureRef = useRef<EnglishUtteranceCapture | null>(null)
  const shadowTextRef = useRef('')

  // Dialogue
  const [userRole, setUserRole] = useState('')
  const [session] = useState(() => new ScriptedDialogueSession())
  const [tick, setTick] = useState(0)
  const [heard, setHeard] = useState('')
  const [score, setScore] = useState<EnglishShadowScore | null>(null)
  const [dialogueStatus, setDialogueStatus] = useState<string | null>(null)
  const [autoPlaying, setAutoPlaying] = useState(false)
  const dialogueCaptureRef = useRef<EnglishUtteranceCapture | null>(null)
  /** Invalidates in-flight ASR when skip / advance races with a late final. */
  const dialogueTurnSeqRef = useRef(0)
  const finishUserTurnRef = useRef<() => Promise<void>>(async () => {})
  const bump = () => setTick((v) => v + 1)

  const roles = useMemo(
    () =>
      listDialogueRoles(
        lines.map((line) => ({
          id: line.id,
          role: line.role,
          text: line.text,
          lineKind: line.lineKind,
        })),
      ),
    [lines],
  )

  const shadowLine = lines[shadowIndex] ?? null
  shadowTextRef.current = shadowLine?.text ?? ''

  useEffect(() => {
    void load()
    return () => {
      shadowCaptureRef.current?.stop()
      shadowCaptureRef.current = null
      dialogueCaptureRef.current?.stop()
      dialogueCaptureRef.current = null
      tts.cancel()
    }
  }, [load])

  useEffect(() => {
    setPageIndex(0)
    setActiveLineId(null)
    setPageUrl(null)
    setPageError(null)
    setTapStatus(null)
    setShadowIndex(0)
    setShadowHeard('')
    setShadowPartial('')
    setShadowScore(null)
    setShadowStatus(null)
    setHeard('')
    setScore(null)
    setDialogueStatus(null)
    dialogueTurnSeqRef.current = 0
    shadowCaptureRef.current?.setMuted(true)
    dialogueCaptureRef.current?.setMuted(true)
  }, [selectedId])

  useEffect(() => {
    if (roles.length > 0 && !roles.includes(userRole)) {
      setUserRole(roles[0]!)
    }
  }, [roles, userRole])

  useEffect(() => {
    const page = pages[pageIndex]
    if (!page || selectedId == null) {
      setPageUrl(null)
      return
    }
    let cancelled = false
    setPageError(null)
    void window.learnWords
      .getEnScriptPageDataUrl(selectedId, page.id)
      .then((url) => {
        if (!cancelled) {
          setPageUrl(url)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPageUrl(null)
          setPageError(err instanceof Error ? err.message : '加载课页失败')
        }
      })
    return () => {
      cancelled = true
    }
  }, [pages, pageIndex, selectedId])

  const speakPrefs = () => prefsForDictationUtterance('en', 'en-US', prefs)

  const speakLine = async (lineId: number, text: string) => {
    setActiveLineId(lineId)
    setTapStatus(`朗读：${text}`)
    await tts.speak(text, 'en-US', { prefs: speakPrefs() })
  }

  const onAttachBook = async () => {
    setAttaching(true)
    setTapStatus('请选择课本根目录以关联当前课页…')
    try {
      const count = await attachPagesFromBook()
      setPageIndex(0)
      setTapStatus(`已关联 ${count} 张课页`)
    } catch (err) {
      const message = err instanceof Error ? err.message : '关联失败'
      if (!/取消/.test(message)) {
        setTapStatus(message)
      }
    } finally {
      setAttaching(false)
    }
  }

  const ensureShadowCapture = () => {
    if (shadowCaptureRef.current) {
      return shadowCaptureRef.current
    }
    const capture = new EnglishUtteranceCapture(
      (text, meta) => {
        if (!meta.isFinal) {
          setShadowPartial(text)
          return
        }
        setShadowPartial('')
        setShadowHeard(text)
        const target = shadowTextRef.current
        if (target) {
          setShadowScore(scoreEnglishShadow(target, text))
        }
        capture.setMuted(true)
        setShadowListening(false)
        setShadowStatus('已识别，可查看得分或进入下一句')
      },
      (next) => {
        if (next === 'unsupported') {
          setShadowStatus('本地 ASR 模型未就绪（npm run models:download）')
        } else if (next === 'denied') {
          setShadowStatus('需要麦克风权限')
        }
      },
    )
    shadowCaptureRef.current = capture
    return capture
  }

  const playShadowModel = async () => {
    if (!shadowLine) {
      return
    }
    shadowCaptureRef.current?.setMuted(true)
    setShadowListening(false)
    setShadowStatus('范读中…')
    await tts.speak(shadowLine.text, 'en-US', { prefs: speakPrefs() })
    setShadowStatus('请点击「开始跟读」后朗读该句')
  }

  const startShadow = async () => {
    if (!shadowLine) {
      return
    }
    setShadowHeard('')
    setShadowPartial('')
    setShadowScore(null)
    const capture = ensureShadowCapture()
    if (capture.status === 'idle') {
      await capture.start()
    }
    capture.setMuted(false)
    setShadowListening(true)
    setShadowStatus('请跟读…')
  }

  const shadowNext = () => {
    if (shadowIndex + 1 >= lines.length) {
      setShadowStatus('本课跟读完成')
      return
    }
    setShadowIndex((v) => v + 1)
    setShadowHeard('')
    setShadowPartial('')
    setShadowScore(null)
    setShadowStatus(null)
    shadowCaptureRef.current?.setMuted(true)
    setShadowListening(false)
  }

  const state = session.state
  void tick
  const current = session.currentLine()

  const ensureDialogueCapture = () => {
    if (dialogueCaptureRef.current) {
      return dialogueCaptureRef.current
    }
    const capture = new EnglishUtteranceCapture(
      (text, meta) => {
        if (session.state.phase !== 'user') {
          return
        }
        if (!meta.isFinal) {
          setHeard(text)
          return
        }
        // Claim this listen turn so a second final cannot double-advance.
        const claimed = dialogueTurnSeqRef.current
        if (claimed === 0) {
          return
        }
        dialogueTurnSeqRef.current = 0
        setHeard(text)
        const line = session.currentLine()
        if (line) {
          setScore(scoreEnglishShadow(line.text, text))
        }
        capture.setMuted(true)
        setDialogueStatus('已识别，进入下一句…')
        void finishUserTurnRef.current()
      },
      (next) => {
        if (next === 'unsupported') {
          setDialogueStatus(
            '本地 ASR 模型未就绪（npm run models:download），可点「跳过」',
          )
        } else if (next === 'denied') {
          setDialogueStatus('需要麦克风权限，可点「跳过」继续')
        }
      },
    )
    dialogueCaptureRef.current = capture
    return capture
  }

  const startUserListening = async () => {
    const line = session.currentLine()
    if (!line || session.state.phase !== 'user') {
      return
    }
    dialogueTurnSeqRef.current += 1
    const turnSeq = dialogueTurnSeqRef.current
    setHeard('')
    setScore(null)
    const capture = ensureDialogueCapture()
    if (capture.status === 'idle') {
      await capture.start()
    }
    if (turnSeq !== dialogueTurnSeqRef.current || session.state.phase !== 'user') {
      return
    }
    if (
      capture.status === 'denied' ||
      capture.status === 'unsupported' ||
      capture.status === 'error'
    ) {
      return
    }
    capture.setMuted(false)
    setDialogueStatus(`轮到你（${userRole}）：请朗读（读完自动下一句）`)
  }

  const startDialogue = async () => {
    if (lines.length === 0 || !userRole) {
      setDialogueStatus('请先选择课文与角色')
      return
    }
    dialogueTurnSeqRef.current = 0
    dialogueCaptureRef.current?.setMuted(true)
    session.start(
      lines.map((line) => ({
        id: line.id,
        role: line.role,
        text: line.text,
        lineKind: line.lineKind,
      })),
      userRole,
    )
    setHeard('')
    setScore(null)
    bump()
    await playOrWait()
  }

  const playOrWait = async () => {
    const snap = session.state
    const line = session.currentLine()
    if (snap.phase === 'done' || !line) {
      dialogueCaptureRef.current?.setMuted(true)
      setDialogueStatus('对话完成')
      setAutoPlaying(false)
      bump()
      return
    }
    if (snap.phase === 'partner') {
      setAutoPlaying(true)
      setDialogueStatus(`${line.role} 说…`)
      dialogueCaptureRef.current?.setMuted(true)
      await tts.speak(line.text, 'en-US', { prefs: speakPrefs() })
      session.advance()
      bump()
      await playOrWait()
      return
    }
    setAutoPlaying(false)
    bump()
    await startUserListening()
  }

  const finishUserTurn = async () => {
    if (session.state.phase !== 'user') {
      return
    }
    dialogueTurnSeqRef.current = 0
    dialogueCaptureRef.current?.setMuted(true)
    session.advance()
    bump()
    await playOrWait()
  }
  finishUserTurnRef.current = finishUserTurn

  const onUserSkip = async () => {
    await finishUserTurn()
  }

  const renderPageStrip = () => {
    if (pages.length === 0) {
      return (
        <div className="en-tapread-empty">
          <p className="muted">
            当前课没有课页。请整本导入（会带课页），或临时关联课本目录。
          </p>
          <button
            type="button"
            disabled={attaching}
            onClick={() => void onAttachBook()}
          >
            {attaching ? '关联中…' : '关联课页目录'}
          </button>
        </div>
      )
    }
    return (
      <>
        <div className="toolbar en-tapread-toolbar">
          <button
            type="button"
            disabled={pageIndex <= 0}
            onClick={() => setPageIndex((v) => Math.max(0, v - 1))}
          >
            上一页
          </button>
          <span className="muted">
            课页 {pageIndex + 1} / {pages.length}
          </span>
          <button
            type="button"
            disabled={pageIndex >= pages.length - 1}
            onClick={() =>
              setPageIndex((v) => Math.min(pages.length - 1, v + 1))
            }
          >
            下一页
          </button>
          <span className="en-tapread-toolbar-sep" aria-hidden="true" />
          <button
            type="button"
            className="ghost"
            disabled={pageZoom <= PAGE_ZOOM_MIN}
            onClick={() =>
              setPageZoom((z) => clampPageZoom(z - PAGE_ZOOM_STEP))
            }
          >
            缩小
          </button>
          <span className="muted en-tapread-zoom-label">
            {Math.round(pageZoom * 100)}%
          </span>
          <button
            type="button"
            className="ghost"
            disabled={pageZoom >= PAGE_ZOOM_MAX}
            onClick={() =>
              setPageZoom((z) => clampPageZoom(z + PAGE_ZOOM_STEP))
            }
          >
            放大
          </button>
          <button
            type="button"
            className="ghost"
            disabled={pageZoom === 1}
            onClick={() => setPageZoom(1)}
          >
            重置
          </button>
        </div>
        {pageError && <p className="error">{pageError}</p>}
        {pageUrl && (
          <div
            className="en-tapread-image-wrap"
            style={{ ['--page-zoom' as string]: String(pageZoom) }}
          >
            <img
              className="en-tapread-image"
              src={pageUrl}
              alt={`Lesson page ${pageIndex + 1}`}
            />
          </div>
        )}
      </>
    )
  }

  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <h1>课文</h1>
          <p className="muted">
            点读（朗读）、跟读、对话一体：同一份导入（台词 + 课页）。整本导入会先清空再写入。
          </p>
        </div>
        <div className="en-mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'tapread'}
            className={mode === 'tapread' ? 'en-mode-tab active' : 'en-mode-tab'}
            onClick={() => setMode('tapread')}
          >
            点读
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'shadow'}
            className={mode === 'shadow' ? 'en-mode-tab active' : 'en-mode-tab'}
            onClick={() => setMode('shadow')}
          >
            跟读
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'dialogue'}
            className={
              mode === 'dialogue' ? 'en-mode-tab active' : 'en-mode-tab'
            }
            onClick={() => setMode('dialogue')}
          >
            对话
          </button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <div className="en-practice-layout en-tapread-layout">
        <EnScriptLibrary hint="导入一次即可用于点读朗读、跟读与对话。整本导入会先清空旧课文。" />

        <div className="en-practice-main">
          {loading && <p className="muted">加载中…</p>}
          {!selectedId && !loading && (
            <p className="muted">请在左侧导入或选择课文。</p>
          )}

          {selectedId != null && mode === 'tapread' && (
            <>
              <div className="en-tapread-pages">{renderPageStrip()}</div>
              <h2 className="en-tapread-lines-title">点选句子朗读</h2>
              {tapStatus && <p className="muted">{tapStatus}</p>}
              <ul className="en-tapread-lines">
                {lines.map((line) => (
                  <li key={line.id}>
                    <button
                      type="button"
                      className={
                        activeLineId === line.id
                          ? 'en-tapread-line active'
                          : 'en-tapread-line'
                      }
                      onClick={() => void speakLine(line.id, line.text)}
                    >
                      <span className="en-tapread-role">{line.role}</span>
                      <span>{line.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {selectedId != null && mode === 'shadow' && (
            <>
              <div className="en-tapread-pages">{renderPageStrip()}</div>
              {!shadowLine && !loading && (
                <p className="muted">当前课没有台词。</p>
              )}
              {shadowLine && (
                <>
                  <p className="meta-row">
                    <span>
                      进度 {shadowIndex + 1} / {lines.length}
                    </span>
                    <span>
                      {shadowLine.role}
                      {shadowLine.lineKind === 'narration' ? ' · 旁白' : ''}
                    </span>
                  </p>
                  <p className="en-target-line">{shadowLine.text}</p>
                  <div className="toolbar">
                    <button type="button" onClick={() => void playShadowModel()}>
                      范读
                    </button>
                    <button
                      type="button"
                      disabled={shadowListening}
                      onClick={() => void startShadow()}
                    >
                      {shadowListening ? '跟读中…' : '开始跟读'}
                    </button>
                    <button type="button" onClick={shadowNext}>
                      下一句
                    </button>
                  </div>
                  {shadowStatus && <p className="muted">{shadowStatus}</p>}
                  {(shadowPartial || shadowHeard) && (
                    <p className="en-heard">
                      识别：{shadowPartial || shadowHeard}
                    </p>
                  )}
                  {shadowScore && (
                    <div className="en-score-card">
                      <strong>得分 {shadowScore.score}</strong>
                      {shadowScore.missingTokens.length > 0 && (
                        <p className="muted">
                          漏词：{shadowScore.missingTokens.join(', ')}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {selectedId != null && mode === 'dialogue' && (
            <>
              {lines.length === 0 && !loading && (
                <p className="muted">当前课没有台词。</p>
              )}
              {lines.length > 0 && (
                <>
                  <label className="en-role-pick">
                    我扮演
                    <select
                      value={userRole}
                      onChange={(e) => setUserRole(e.target.value)}
                      disabled={autoPlaying}
                    >
                      {roles.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="toolbar">
                    <button
                      type="button"
                      disabled={autoPlaying}
                      onClick={() => void startDialogue()}
                    >
                      开始对话
                    </button>
                    {state.phase === 'user' && (
                      <button type="button" onClick={() => void onUserSkip()}>
                        下一句 / 跳过
                      </button>
                    )}
                  </div>
                  {dialogueStatus && <p className="muted">{dialogueStatus}</p>}
                  {current && state.phase !== 'done' && (
                    <div className="en-dialogue-card">
                      <p className="meta-row">
                        <span>
                          {state.index + 1} / {lines.length}
                        </span>
                        <span>
                          {current.role}
                          {state.phase === 'user' ? '（你）' : '（对方）'}
                        </span>
                      </p>
                      <p className="en-target-line">{current.text}</p>
                    </div>
                  )}
                  {heard && <p className="en-heard">识别：{heard}</p>}
                  {score && (
                    <div className="en-score-card">
                      <strong>得分 {score.score}</strong>
                    </div>
                  )}
                  {state.phase === 'done' && (
                    <p className="ok-text">本课对话练习完成。</p>
                  )}
                  <ol className="en-script-preview">
                    {lines.map((line, i) => (
                      <li
                        key={line.id}
                        className={
                          state.phase !== 'idle' && i === state.index
                            ? 'active'
                            : undefined
                        }
                      >
                        <strong>{line.role}</strong>: {line.text}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

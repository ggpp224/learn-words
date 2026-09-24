import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useDictationStore } from '@/store/dictationStore'
import { useWordBankStore } from '@/store/wordBankStore'
import { useNavStore } from '@/store/navStore'
import { useTtsSettingsStore } from '@/store/ttsSettingsStore'
import {
  SPEAK_CONTENT_SCOPE_OPTIONS,
  type SpeakContentScope,
} from '@/domain/SpeakContentScope'
import { TtsSettingsPanel } from '@/views/TtsSettingsPanel'

function HelpIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5" />
      <path d="M12 17.5h.01" />
    </svg>
  )
}

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A10.94 10.94 0 0 1 12 5c7 0 11 7 11 7a21.8 21.8 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <path d="M1 1l22 22" />
    </svg>
  )
}

function maskText(text: string): string {
  const count = Math.max(2, [...text.trim()].length)
  return '*'.repeat(count)
}

function GlossRevealRow({
  label,
  value,
  revealed,
  onToggle,
}: {
  label: string
  value: string
  revealed: boolean
  onToggle: () => void
}) {
  return (
    <p className="meaning gloss">
      <span className="gloss-label">{label}</span>
      <span className="gloss-text">
        {revealed ? value : maskText(value)}
      </span>
      <button
        type="button"
        className="gloss-reveal-btn"
        aria-label={revealed ? `隐藏${label}` : `显示${label}`}
        title={revealed ? `隐藏${label}` : `显示${label}`}
        aria-pressed={revealed}
        onClick={onToggle}
      >
        <EyeIcon open={revealed} />
      </button>
    </p>
  )
}

export function DictationPage() {
  const subject = useNavStore((s) => s.subject)
  const {
    session,
    answer,
    showMeaning,
    speechHint,
    speechStatus,
    feedback,
    lastHeardRaw,
    lastHeardAt,
    lastHeardIsCommand,
    lastHeardIsFinal,
    heardLog,
    micLevel,
    audioChunksSent,
    audioChunksAcked,
    micMuted,
    busy,
    setAnswer,
    setShowMeaning,
    submitAnswer,
    markUnknown,
    skipToNext,
    skipToPrevious,
    replay,
    stop,
    startFromWordbook,
    startFromWrongBook,
    mode,
  } = useDictationStore()
  const selectedWordbookId = useWordBankStore((s) => s.selectedWordbookId)
  const wordFilter = useWordBankStore((s) => s.filter)
  const isScopedBook = useWordBankStore((s) => s.isScopedBook)
  const speakScope = useTtsSettingsStore((s) => s.bySubject[subject].speakScope)
  const setSpeakScope = useTtsSettingsStore((s) => s.setSpeakScope)

  const [helpOpen, setHelpOpen] = useState(false)
  const [spellingRevealed, setSpellingRevealed] = useState(false)
  const [meaningRevealed, setMeaningRevealed] = useState(false)
  const helpWrapRef = useRef<HTMLDivElement>(null)
  const helpTitleId = useId()
  const currentWordId = session.current?.id

  useEffect(() => {
    setSpellingRevealed(false)
    setMeaningRevealed(false)
  }, [currentWordId])

  const helpText =
    subject === 'zh'
      ? '听读后输入汉字/词语并提交；提交后不会自动跳词。朗读结束后可说「好了/下一个」或「上一个/上个」切词，或「重读/再读一遍」重读，也可点按钮。快捷键：⌘/Ctrl+← 上一个，⌘/Ctrl+→ 下一个。'
      : '听读后可输入提交；提交后不会自动跳词。朗读结束后可说「好了/下一个」或「上一个/上个」切词，或「重读/再读一遍/repeat」重读，也可点按钮。快捷键：⌘/Ctrl+← 上一个，⌘/Ctrl+→ 下一个。'

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) {
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        void skipToNext('快捷键：下一个')
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        void skipToPrevious('快捷键：上一个')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [skipToNext, skipToPrevious])

  useEffect(() => {
    if (!helpOpen) {
      return
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!helpWrapRef.current?.contains(event.target as Node)) {
        setHelpOpen(false)
      }
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHelpOpen(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [helpOpen])

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void submitAnswer()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void submitAnswer()
    }
  }

  const canSkip =
    !busy &&
    !!session.current &&
    (session.phase === 'awaitingAnswer' ||
      session.phase === 'speaking' ||
      session.phase === 'judging')
  const canGoPrevious = canSkip && session.currentIndex > 0

  const wrongLabel = subject === 'zh' ? '错字本' : '错词本'
  const meaningLabel = subject === 'zh' ? '显示释义' : '显示中文释义'
  const inputPlaceholder =
    session.phase === 'speaking'
      ? '正在朗读…'
      : subject === 'zh'
        ? '输入汉字或词语'
        : '输入英文拼写'

  return (
    <section className="page dictation-page">
      <header className="page-header page-header-compact dictation-bar">
        <div className="dictation-bar-title">
          <h1>默写</h1>
          <div className="help-anchor" ref={helpWrapRef}>
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              aria-label="使用说明"
              title="使用说明"
              aria-expanded={helpOpen}
              aria-haspopup="dialog"
              onClick={() => setHelpOpen((v) => !v)}
            >
              <HelpIcon />
            </button>
            {helpOpen && (
              <div
                className="help-popover"
                role="dialog"
                aria-labelledby={helpTitleId}
              >
                <h2 id={helpTitleId} className="help-popover-title">
                  使用说明
                </h2>
                <p>{helpText}</p>
              </div>
            )}
          </div>
        </div>

        <div className="dictation-bar-controls">
          <label className="checkbox checkbox-compact">
            <input
              type="checkbox"
              checked={showMeaning}
              onChange={(e) => setShowMeaning(e.target.checked)}
            />
            {meaningLabel}
          </label>
          <label className="speak-scope-field">
            <span className="visually-hidden">朗读范围</span>
            <select
              className="select-compact"
              value={speakScope}
              aria-label="朗读范围"
              title="朗读范围"
              onChange={(e) =>
                setSpeakScope(subject, e.target.value as SpeakContentScope)
              }
            >
              {SPEAK_CONTENT_SCOPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <TtsSettingsPanel subject={subject} compact />
          <div className="dictation-bar-actions">
            {selectedWordbookId !== null && (
              <button
                type="button"
                className="btn-compact"
                onClick={() =>
                  void startFromWordbook(
                    selectedWordbookId,
                    isScopedBook() ? wordFilter : undefined,
                  )
                }
              >
                重开词库
              </button>
            )}
            <button
              type="button"
              className="btn-compact"
              onClick={() => void startFromWrongBook()}
            >
              复习{wrongLabel.replace('本', '')}
            </button>
            <button type="button" className="btn-compact" onClick={stop}>
              结束
            </button>
          </div>
        </div>
      </header>

      {!session.current && !session.finished && (
        <div className="empty-state">
          <p>
            尚未开始。请从「{subject === 'zh' ? '生字词库' : '词库'}」选择，或直接复习
            {wrongLabel}。
          </p>
          <button
            type="button"
            className="primary"
            onClick={() => void startFromWrongBook()}
          >
            复习{wrongLabel}
          </button>
        </div>
      )}

      {session.finished && (
        <div className="empty-state">
          <p>
            本轮结束。正确 {session.correctCount}，错误 {session.incorrectCount}。
          </p>
        </div>
      )}

      {session.current && (
        <div className="dictation-card">
          <div className="meta-row">
            <span>
              进度 {session.currentIndex + 1} / {session.queue.length}
            </span>
            <span>
              模式：
              {mode === 'wrong' ? `${wrongLabel}复习` : '词库默写'}
            </span>
            <span className={`speech-status ${speechStatus}`}>
              语音：{speechStatus}
            </span>
          </div>

          {subject === 'zh' ? (
            <>
              <p className="phonetic prompt-phonetic">
                {session.current.phonetic?.trim()
                  ? session.current.phonetic
                  : '（暂无拼音）'}
              </p>
              <GlossRevealRow
                label="生词"
                value={session.current.spelling}
                revealed={spellingRevealed}
                onToggle={() => setSpellingRevealed((v) => !v)}
              />
              {showMeaning && (
                <GlossRevealRow
                  label="释义"
                  value={
                    session.current.meaning?.trim() &&
                    !/^（(自定义|待补充释义)）$/.test(
                      session.current.meaning.trim(),
                    )
                      ? session.current.meaning
                      : '（暂无释义）'
                  }
                  revealed={meaningRevealed}
                  onToggle={() => setMeaningRevealed((v) => !v)}
                />
              )}
              <p className="muted dictation-hint">
                先听组词提示（如「篱笆的篱」），再在下方默写汉字
              </p>
            </>
          ) : (
            <>
              {showMeaning && (
                <p className="meaning">{session.current.meaning}</p>
              )}
              {session.current.phonetic && (
                <p className="phonetic">{session.current.phonetic}</p>
              )}
            </>
          )}

          <form className="answer-form" onSubmit={onSubmit}>
            <input
              autoFocus
              value={answer}
              disabled={busy || session.phase === 'speaking'}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={inputPlaceholder}
              aria-label={subject === 'zh' ? '汉字输入' : '拼写输入'}
            />
            <div className="actions">
              <button
                type="submit"
                className="primary"
                disabled={busy || session.phase !== 'awaitingAnswer'}
              >
                提交
              </button>
              <button
                type="button"
                disabled={!canGoPrevious}
                onClick={() => void skipToPrevious('已回到：上一个')}
              >
                上一个
              </button>
              <button
                type="button"
                disabled={!canSkip}
                onClick={() => void skipToNext('已跳过：下一个')}
              >
                下一个
              </button>
              <button
                type="button"
                disabled={busy || !session.current}
                onClick={() => void replay()}
              >
                重读
              </button>
              <button
                type="button"
                className="danger"
                disabled={!canSkip}
                onClick={() => void markUnknown()}
              >
                不会
              </button>
            </div>
          </form>

          {feedback && <p className="feedback">{feedback}</p>}
          <div className="heard-box">
            <div className="heard-label">识别调试（SenseVoice 整句识别）</div>
            <div className="mic-meter">
              <div
                className="mic-meter-fill"
                style={{ width: `${Math.min(100, Math.round(micLevel * 400))}%` }}
              />
            </div>
            <div className="heard-meta">
              音量 {(micLevel * 100).toFixed(1)}% · 送出 {audioChunksSent} 包 ·
              引擎确认 {audioChunksAcked} 包 ·{' '}
              {micMuted ? '暂停听口令' : '正在听口令'}
            </div>
            <div className="heard-label" style={{ marginTop: 10 }}>
              当前识别
            </div>
            <div
              className={`heard-value ${lastHeardIsCommand ? 'command' : ''}`}
            >
              {lastHeardRaw
                ? `${lastHeardRaw}${lastHeardIsFinal ? '' : '…'}`
                : '（尚未识别到内容）'}
            </div>
            {lastHeardAt && (
              <div className="heard-meta">
                {new Date(lastHeardAt).toLocaleTimeString()} ·{' '}
                {lastHeardIsFinal ? '最终结果' : '中间结果'} ·{' '}
                {lastHeardIsCommand ? '匹配口令' : '未匹配口令'}
              </div>
            )}
            {heardLog.length > 0 && (
              <div className="heard-log">
                {heardLog.map((item, index) => (
                  <div key={`${item.at}-${index}`} className="heard-log-item">
                    <span className="heard-log-time">
                      {new Date(item.at).toLocaleTimeString()}
                    </span>
                    <span>
                      {item.text}
                      {item.final ? '' : '…'}
                      {item.isCommand ? ' ✓' : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          {speechHint && <p className="muted">{speechHint}</p>}
        </div>
      )}
    </section>
  )
}

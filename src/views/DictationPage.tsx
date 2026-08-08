import { useEffect, type FormEvent, type KeyboardEvent } from 'react'
import { useDictationStore } from '@/store/dictationStore'
import { useWordBankStore } from '@/store/wordBankStore'

export function DictationPage() {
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
    replay,
    stop,
    startFromWordbook,
    startFromWrongBook,
    mode,
  } = useDictationStore()
  const selectedWordbookId = useWordBankStore((s) => s.selectedWordbookId)
  const wordFilter = useWordBankStore((s) => s.filter)
  const isScopedBook = useWordBankStore((s) => s.isScopedBook)

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== 'ArrowRight') {
        return
      }
      event.preventDefault()
      void skipToNext('快捷键：下一个')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [skipToNext])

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

  return (
    <section className="page dictation-page">
      <header className="page-header">
        <h1>默写</h1>
        <p>
          听读后可输入提交；提交后不会自动跳词。朗读结束后可说「好了/下一个」切词，或「重读/再读一遍/repeat」重读，也可点按钮。
        </p>
      </header>

      <div className="toolbar">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={showMeaning}
            onChange={(e) => setShowMeaning(e.target.checked)}
          />
          显示中文释义
        </label>
        <div className="toolbar-actions">
          {selectedWordbookId !== null && (
            <button
              type="button"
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
          <button type="button" onClick={() => void startFromWrongBook()}>
            复习错词
          </button>
          <button type="button" onClick={stop}>
            结束
          </button>
        </div>
      </div>

      {!session.current && !session.finished && (
        <div className="empty-state">
          <p>尚未开始。请从「词库」选择词库，或直接复习错词。</p>
          <button type="button" className="primary" onClick={() => void startFromWrongBook()}>
            复习错词本
          </button>
        </div>
      )}

      {session.finished && (
        <div className="empty-state">
          <p>本轮结束。正确 {session.correctCount}，错误 {session.incorrectCount}。</p>
        </div>
      )}

      {session.current && (
        <div className="dictation-card">
          <div className="meta-row">
            <span>
              进度 {session.currentIndex + 1} / {session.queue.length}
            </span>
            <span>模式：{mode === 'wrong' ? '错词复习' : '词库默写'}</span>
            <span className={`speech-status ${speechStatus}`}>
              语音：{speechStatus}
            </span>
          </div>

          {showMeaning && (
            <p className="meaning">{session.current.meaning}</p>
          )}
          {session.current.phonetic && (
            <p className="phonetic">{session.current.phonetic}</p>
          )}

          <form className="answer-form" onSubmit={onSubmit}>
            <input
              autoFocus
              value={answer}
              disabled={busy || session.phase === 'speaking'}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={
                session.phase === 'speaking'
                  ? '正在朗读…'
                  : '输入英文拼写'
              }
              aria-label="拼写输入"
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
              引擎确认 {audioChunksAcked} 包 · {micMuted ? '暂停听口令' : '正在听口令'}
            </div>
            <div className="heard-label" style={{ marginTop: 10 }}>
              当前识别
            </div>
            <div className={`heard-value ${lastHeardIsCommand ? 'command' : ''}`}>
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

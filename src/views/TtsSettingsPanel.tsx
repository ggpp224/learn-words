import { useCallback, useEffect, useId, useState } from 'react'
import type { Subject } from '@/shared/ipc'
import {
  DEFAULT_TTS_PREFS,
  normalizeTtsPrefs,
  type TtsVoicePrefs,
} from '@/domain/TtsVoicePrefs'
import { useTtsSettingsStore } from '@/store/ttsSettingsStore'
import {
  BrowserTtsAdapter,
  voicesForLang,
  loadVoices,
} from '@/infrastructure/tts/BrowserTtsAdapter'

const previewTts = new BrowserTtsAdapter()

interface TtsSettingsPanelProps {
  subject: Subject
  compact?: boolean
}

function rateLabel(rate: number): string {
  if (rate < 0.85) {
    return '较慢'
  }
  if (rate > 1.15) {
    return '较快'
  }
  return '正常'
}

function SettingsIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v2.5M12 20.5V23M4.2 4.2l1.8 1.8M18 18l1.8 1.8M1 12h2.5M20.5 12H23M4.2 19.8l1.8-1.8M18 6l1.8-1.8" />
    </svg>
  )
}

export function TtsSettingsPanel({
  subject,
  compact = false,
}: TtsSettingsPanelProps) {
  const saved = useTtsSettingsStore((s) => s.bySubject[subject])
  const replacePrefs = useTtsSettingsStore((s) => s.replacePrefs)

  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<TtsVoicePrefs>(saved)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [previewing, setPreviewing] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const titleId = useId()

  const lang = subject === 'zh' ? 'zh-CN' : 'en-US'

  const refreshVoices = useCallback(async () => {
    setRefreshing(true)
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.getVoices()
      }
      const all = await loadVoices()
      setVoices(voicesForLang(all, lang) as SpeechSynthesisVoice[])
    } finally {
      setRefreshing(false)
    }
  }, [lang])

  useEffect(() => {
    void refreshVoices()
  }, [refreshVoices])

  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  const openDialog = () => {
    setDraft(normalizeTtsPrefs(saved))
    setOpen(true)
  }

  const closeWithoutSaving = () => {
    previewTts.cancel()
    setOpen(false)
  }

  const confirm = () => {
    previewTts.cancel()
    replacePrefs(subject, draft)
    setOpen(false)
  }

  const onPreview = async () => {
    setPreviewing(true)
    try {
      const sample =
        subject === 'zh' ? '你好，这是朗读试听。' : 'Hello, this is a voice preview.'
      await previewTts.speak(sample, lang, {
        prefs: draft,
        keepPunctuation: true,
      })
    } catch {
      // ignore preview failures
    } finally {
      setPreviewing(false)
    }
  }

  const patchDraft = (partial: Partial<TtsVoicePrefs>) => {
    setDraft((prev) => normalizeTtsPrefs({ ...prev, ...partial }))
  }

  return (
    <div className="tts-settings">
      <button
        type="button"
        className={`icon-btn${compact ? ' icon-btn-sm' : ''}`}
        aria-label="朗读设置"
        title="朗读设置"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openDialog}
      >
        <SettingsIcon size={compact ? 12 : 18} />
      </button>

      {open && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeWithoutSaving()
            }
          }}
        >
          <div
            className="modal-dialog tts-settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <header className="modal-header">
              <h2 id={titleId}>朗读设置</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="关闭"
                onClick={closeWithoutSaving}
              >
                ×
              </button>
            </header>

            <div className="tts-settings-panel">
              <label className="tts-settings-row">
                <span className="tts-label">
                  语速 {draft.rate.toFixed(1)}（{rateLabel(draft.rate)}）
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.1}
                  value={draft.rate}
                  onChange={(e) => patchDraft({ rate: Number(e.target.value) })}
                />
              </label>

              <label className="tts-settings-row">
                <span className="tts-label">音调 {draft.pitch.toFixed(1)}</span>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={draft.pitch}
                  onChange={(e) =>
                    patchDraft({ pitch: Number(e.target.value) })
                  }
                />
              </label>

              <label className="tts-settings-row">
                <span className="tts-label">音色（共 {voices.length} 个）</span>
                <select
                  value={
                    draft.voiceURI
                      ? `uri:${draft.voiceURI}`
                      : draft.voiceName
                        ? `name:${draft.voiceName}`
                        : ''
                  }
                  onChange={(e) => {
                    const raw = e.target.value
                    if (!raw) {
                      patchDraft({ voiceURI: null, voiceName: null })
                      return
                    }
                    const voice = voices.find(
                      (v) =>
                        raw === `uri:${v.voiceURI}` || raw === `name:${v.name}`,
                    )
                    patchDraft({
                      voiceURI: voice?.voiceURI ?? null,
                      voiceName: voice?.name ?? null,
                    })
                  }}
                >
                  <option value="">系统默认</option>
                  {voices.map((voice) => (
                    <option
                      key={`${voice.voiceURI}-${voice.name}`}
                      value={`uri:${voice.voiceURI}`}
                    >
                      {voice.name}（{voice.lang}）
                    </option>
                  ))}
                </select>
              </label>

              <div className="tts-settings-actions">
                <button
                  type="button"
                  disabled={previewing}
                  onClick={() => void onPreview()}
                >
                  {previewing ? '试听中…' : '试听'}
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={refreshing}
                  onClick={() => void refreshVoices()}
                >
                  {refreshing ? '刷新中…' : '刷新音色'}
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => setDraft({ ...DEFAULT_TTS_PREFS })}
                >
                  恢复默认
                </button>
              </div>
              <p className="muted tts-hint">
                设置按「{subject === 'zh' ? '语文' : '英语'}」分别记忆。当前使用系统
                TTS；可在 macOS「系统设置 → 辅助功能 → 朗读内容 → 系统声音 →
                管理声音」下载更多「优化版 / Premium」中文或英文音色，下载后点「刷新音色」。
              </p>
            </div>

            <footer className="modal-footer">
              <button type="button" className="ghost" onClick={closeWithoutSaving}>
                取消
              </button>
              <button type="button" className="primary" onClick={confirm}>
                确定
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  )
}

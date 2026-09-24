import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { EntryKind, OcrCandidate } from '@/shared/ipc'
import {
  extractSelectableChars,
  sliceSelectableRange,
} from '@/domain/OcrTextSelection'
import { inferEntryKind } from '@/domain/OcrCandidateNormalizer'

interface EditableCandidate {
  id: string
  spelling: string
  entryKind: EntryKind
  markType: OcrCandidate['markType']
  included: boolean
}

interface MarkedImportModalProps {
  wordbookName: string
  onClose: () => void
  onImport: (
    entries: Array<{ spelling: string; entryKind: EntryKind }>,
  ) => Promise<void>
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('读取图片失败'))
      }
    }
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

export function MarkedImportModal({
  wordbookName,
  onClose,
  onImport,
}: MarkedImportModalProps) {
  const titleId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const draggingRef = useRef(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [candidates, setCandidates] = useState<EditableCandidate[]>([])
  const [fullText, setFullText] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
  const [selStart, setSelStart] = useState<number | null>(null)
  const [selEnd, setSelEnd] = useState<number | null>(null)

  const selectableChars = useMemo(
    () => extractSelectableChars(fullText),
    [fullText],
  )

  useEffect(() => {
    return () => {
      if (previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  useEffect(() => {
    const stopDrag = () => {
      draggingRef.current = false
    }
    window.addEventListener('mouseup', stopDrag)
    return () => window.removeEventListener('mouseup', stopDrag)
  }, [])

  async function handleFile(file: File | undefined) {
    if (!file) {
      return
    }
    setBusy(true)
    setStatus('正在识别全文…')
    setCandidates([])
    setFullText('')
    setSelStart(null)
    setSelEnd(null)
    try {
      const dataUrl = await fileToDataUrl(file)
      setPreviewUrl((prev) => {
        if (prev?.startsWith('blob:')) {
          URL.revokeObjectURL(prev)
        }
        return URL.createObjectURL(file)
      })
      const result = await window.learnWords.recognizeMarkedText(dataUrl)
      setFullText(result.fullText ?? '')
      const next = result.candidates.map((c, index) => ({
        id: `auto-${c.spelling}-${index}`,
        spelling: c.spelling,
        entryKind: c.entryKind,
        markType: c.markType,
        included: true,
      }))
      setCandidates(next)
      setStatus(
        result.message ??
          (result.fullText
            ? '全文已识别，请划选生字词加入待入库'
            : '识别完成'),
      )
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '识别失败')
    } finally {
      setBusy(false)
    }
  }

  function addManualSelection() {
    if (selStart == null || selEnd == null) {
      setStatus('请先在全文中划选生字或生词')
      return
    }
    const picked = sliceSelectableRange(selectableChars, selStart, selEnd)
    if (!picked) {
      setStatus('选中内容无效，请重新划选含汉字的片段')
      return
    }
    setCandidates((prev) => {
      if (prev.some((c) => c.spelling === picked.spelling)) {
        return prev.map((c) =>
          c.spelling === picked.spelling ? { ...c, included: true } : c,
        )
      }
      return [
        ...prev,
        {
          id: `manual-${picked.spelling}-${Date.now()}`,
          spelling: picked.spelling,
          entryKind: picked.entryKind,
          markType: 'manual' as const,
          included: true,
        },
      ]
    })
    setStatus(`已加入「${picked.spelling}」，可继续划选`)
    setSelStart(null)
    setSelEnd(null)
  }

  async function handleConfirm() {
    const entries = candidates
      .filter((c) => c.included && c.spelling.trim())
      .map((c) => ({
        spelling: c.spelling.trim(),
        entryKind: c.entryKind,
      }))
    if (entries.length === 0) {
      setStatus('请至少划选或保留一个生字词')
      return
    }
    setImporting(true)
    try {
      await onImport(entries)
      onClose()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '入库失败')
    } finally {
      setImporting(false)
    }
  }

  const hasSelection = selStart != null && selEnd != null
  const selectionPreview = hasSelection
    ? sliceSelectableRange(selectableChars, selStart, selEnd)?.spelling
    : null

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog modal-dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <h2 id={titleId}>上传图片识字 · {wordbookName}</h2>
          <button type="button" className="ghost" onClick={onClose}>
            关闭
          </button>
        </header>

        <div className="modal-body">
          <p className="muted">
            上传课本照片后由本地 <strong>Ollama Qwen2.5-VL</strong> 识别全文。
            请在文字上按住拖动划选生字词并点「加入选中」；模型会尝试识别任意颜色的圈/下划线词（可改可删）。
          </p>

          <div className="import-upload-row">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={(event) => {
                void handleFile(event.target.files?.[0])
                event.target.value = ''
              }}
            />
            <button
              type="button"
              className="primary"
              disabled={busy || importing}
              onClick={() => inputRef.current?.click()}
            >
              {busy ? '识别中…' : '选择图片'}
            </button>
          </div>

          {previewUrl && (
            <div className="import-preview">
              <img src={previewUrl} alt="待识别课本照片预览" />
            </div>
          )}

          {status && <p className="muted">{status}</p>}

          {selectableChars.length > 0 && (
            <div className="import-select-panel">
              <div className="import-select-toolbar">
                <span className="muted">
                  划选全文
                  {selectionPreview ? `（当前：${selectionPreview}）` : ''}
                </span>
                <button
                  type="button"
                  className="primary"
                  disabled={!hasSelection || busy || importing}
                  onClick={addManualSelection}
                >
                  加入选中
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={!hasSelection}
                  onClick={() => {
                    setSelStart(null)
                    setSelEnd(null)
                  }}
                >
                  清除划选
                </button>
              </div>
              <div
                className="import-char-grid"
                role="listbox"
                aria-label="识别出的文字，可划选"
                onMouseLeave={() => {
                  draggingRef.current = false
                }}
              >
                {selectableChars.map((ch, index) => {
                  const selected =
                    selStart != null &&
                    selEnd != null &&
                    index >= Math.min(selStart, selEnd) &&
                    index <= Math.max(selStart, selEnd)
                  return (
                    <button
                      key={`${ch}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={
                        selected
                          ? 'import-char-chip selected'
                          : 'import-char-chip'
                      }
                      onMouseDown={(event) => {
                        event.preventDefault()
                        draggingRef.current = true
                        setSelStart(index)
                        setSelEnd(index)
                      }}
                      onMouseEnter={() => {
                        if (!draggingRef.current || selStart == null) {
                          return
                        }
                        setSelEnd(index)
                      }}
                      onClick={() => {
                        // Single click selects one char when not dragging range.
                        if (selStart === index && selEnd === index) {
                          return
                        }
                        if (!draggingRef.current) {
                          setSelStart(index)
                          setSelEnd(index)
                        }
                      }}
                    >
                      {ch}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {candidates.length > 0 && (
            <ul className="import-candidate-list">
              {candidates.map((item, index) => (
                <li key={item.id} className="import-candidate-item">
                  <label className="checkbox-compact">
                    <input
                      type="checkbox"
                      checked={item.included}
                      onChange={(event) => {
                        const included = event.target.checked
                        setCandidates((prev) =>
                          prev.map((c, i) =>
                            i === index ? { ...c, included } : c,
                          ),
                        )
                      }}
                    />
                    入库
                  </label>
                  <input
                    className="import-spelling-input"
                    value={item.spelling}
                    onChange={(event) => {
                      const spelling = event.target.value
                      setCandidates((prev) =>
                        prev.map((c, i) =>
                          i === index
                            ? {
                                ...c,
                                spelling,
                                entryKind: inferEntryKind(spelling.trim() || c.spelling),
                              }
                            : c,
                        ),
                      )
                    }}
                    aria-label="生字词"
                  />
                  <select
                    value={item.entryKind}
                    onChange={(event) => {
                      const entryKind = event.target.value as EntryKind
                      setCandidates((prev) =>
                        prev.map((c, i) =>
                          i === index ? { ...c, entryKind } : c,
                        ),
                      )
                    }}
                    aria-label="类型"
                  >
                    <option value="char">生字</option>
                    <option value="word">生词</option>
                  </select>
                  <span className="muted">
                    {item.markType === 'circle'
                      ? '圈'
                      : item.markType === 'underline'
                        ? '划线'
                        : '划选'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer className="modal-footer">
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            disabled={
              importing ||
              busy ||
              candidates.filter((c) => c.included && c.spelling.trim()).length ===
                0
            }
            onClick={() => void handleConfirm()}
          >
            {importing ? '入库中…' : '确认入库'}
          </button>
        </footer>
      </div>
    </div>
  )
}

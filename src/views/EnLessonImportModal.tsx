import { useEffect, useId, useRef, useState } from 'react'
import type { EnBookImportProgress, EnScriptImportLine } from '@/shared/ipc'

interface EnLessonImportModalProps {
  onClose: () => void
  onImported: () => void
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

interface EditableLine {
  id: string
  role: string
  text: string
  lineKind: 'dialogue' | 'narration'
  pageSeq: number | null
  bbox: EnScriptImportLine['bbox']
}

/**
 * Import English lesson dialogue from local textbook page photos (user-owned).
 */
export function EnLessonImportModal({
  onClose,
  onImported,
}: EnLessonImportModalProps) {
  const titleId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [grade, setGrade] = useState('3')
  const [term, setTerm] = useState('1')
  const [unit, setUnit] = useState('1')
  const [lesson, setLesson] = useState('1')
  const [unitTitle, setUnitTitle] = useState('')
  const [lines, setLines] = useState<EditableLine[]>([])
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
  const [bookBusy, setBookBusy] = useState(false)
  const [bookProgress, setBookProgress] = useState<EnBookImportProgress | null>(
    null,
  )
  const [pagePaths, setPagePaths] = useState<string[]>([])

  useEffect(() => {
    return window.learnWords.onEnBookImportProgress((progress) => {
      setBookProgress(progress)
      setStatus(progress.message)
    })
  }, [])

  const onPickFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return
    }
    setBusy(true)
    setStatus('正在用本地 Ollama 抽取英文台词…')
    try {
      const list = Array.from(files).slice(0, 12)
      const localPaths = list
        .map((file) => (file as File & { path?: string }).path)
        .filter((p): p is string => typeof p === 'string' && p.length > 0)
      setPagePaths(localPaths)
      const dataUrls = await Promise.all(list.map(fileToDataUrl))
      const result = await window.learnWords.recognizeEnDialogue(dataUrls)
      setTitle((prev) => prev || result.title || '')
      setLines(
        result.lines.map((line, index) => ({
          id: `line-${index}-${Date.now()}`,
          role: line.role,
          text: line.text,
          lineKind: line.lineKind === 'narration' ? 'narration' : 'dialogue',
          pageSeq:
            line.pageSeq == null || !Number.isFinite(Number(line.pageSeq))
              ? null
              : Math.floor(Number(line.pageSeq)),
          bbox: line.bbox ?? null,
        })),
      )
      const pathHint =
        localPaths.length > 0
          ? `，已记录 ${localPaths.length} 张本机课页路径`
          : ''
      setStatus(
        (result.message ?? `已抽取 ${result.lines.length} 句`) + pathHint,
      )
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '识别失败')
    } finally {
      setBusy(false)
      if (inputRef.current) {
        inputRef.current.value = ''
      }
    }
  }

  const onImportWholeBook = async () => {
    setBookBusy(true)
    setBookProgress(null)
    setStatus('请选择课本根目录（如「英语_三年级上册」）…')
    try {
      const result = await window.learnWords.importEnBookFromFolder()
      setStatus(
        `整本导入完成：成功 ${result.imported} 课，跳过 ${result.skipped}，失败 ${result.failed}` +
          (result.failures[0]
            ? `。首个失败：${result.failures[0].title}（${result.failures[0].reason}）`
            : ''),
      )
      onImported()
      if (result.imported > 0) {
        onClose()
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '整本导入失败'
      if (!/取消/.test(message)) {
        setStatus(message)
      } else {
        setStatus('已取消整本导入')
      }
    } finally {
      setBookBusy(false)
    }
  }

  const onConfirm = async () => {
    const payload: EnScriptImportLine[] = lines
      .map((line) => ({
        role: line.role.trim(),
        text: line.text.trim(),
        lineKind: line.lineKind,
        pageSeq: line.pageSeq,
        bbox: line.bbox,
      }))
      .filter((line) => line.text.length > 0)
    if (payload.length === 0) {
      setStatus('请先识别或手工添加台词')
      return
    }
    setImporting(true)
    try {
      await window.learnWords.importEnScript({
        title: title.trim() || 'Imported lesson',
        grade: Number(grade) || null,
        term: Number(term) || null,
        unit: Number(unit) || null,
        lesson: Number(lesson) || null,
        unitTitle: unitTitle.trim() || null,
        lines: payload,
        pagePaths: pagePaths.length > 0 ? pagePaths : null,
      })
      onImported()
      onClose()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '入库失败')
    } finally {
      setImporting(false)
    }
  }

  const locked = busy || importing || bookBusy

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog modal-dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id={titleId}>导入英语课文台词</h2>
          <button type="button" className="ghost" onClick={onClose}>
            关闭
          </button>
        </div>
        <div className="modal-body">
          <p className="muted">
            选择你已购买的课本课页。支持单课多图，或整本导入（扫描 Unit/Lesson，
            一次写入台词 + 课页，供跟读 / 对话 / 点读共用）。整本导入会先清空已有课文。
          </p>
          <div className="toolbar">
            <button
              type="button"
              disabled={locked}
              onClick={() => inputRef.current?.click()}
            >
              {busy ? '识别中…' : '选择课页图片'}
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => void onImportWholeBook()}
            >
              {bookBusy ? '整本导入中…' : '整本导入（选目录）'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(event) => void onPickFiles(event.target.files)}
            />
          </div>
          {bookProgress && bookProgress.total > 0 && (
            <p className="muted">
              进度 {bookProgress.current}/{bookProgress.total}
              {bookProgress.title ? ` · ${bookProgress.title}` : ''}
            </p>
          )}
          {status && <p className="muted">{status}</p>}
          <div className="en-import-meta">
            <label>
              标题
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Lesson 1 Two families"
                disabled={bookBusy}
              />
            </label>
            <label>
              年级
              <input
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                disabled={bookBusy}
              />
            </label>
            <label>
              册
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                disabled={bookBusy}
              />
            </label>
            <label>
              单元
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                disabled={bookBusy}
              />
            </label>
            <label>
              课
              <input
                value={lesson}
                onChange={(e) => setLesson(e.target.value)}
                disabled={bookBusy}
              />
            </label>
            <label>
              单元名
              <input
                value={unitTitle}
                onChange={(e) => setUnitTitle(e.target.value)}
                placeholder="Family"
                disabled={bookBusy}
              />
            </label>
          </div>
          <div className="en-line-editor">
            {lines.map((line, index) => (
              <div key={line.id} className="en-line-row">
                <input
                  className="en-role-input"
                  value={line.role}
                  disabled={bookBusy}
                  onChange={(e) => {
                    const role = e.target.value
                    setLines((prev) =>
                      prev.map((item, i) =>
                        i === index ? { ...item, role } : item,
                      ),
                    )
                  }}
                  placeholder="Role"
                />
                <input
                  className="en-text-input"
                  value={line.text}
                  disabled={bookBusy}
                  onChange={(e) => {
                    const text = e.target.value
                    setLines((prev) =>
                      prev.map((item, i) =>
                        i === index ? { ...item, text } : item,
                      ),
                    )
                  }}
                  placeholder="English line"
                />
                <select
                  value={line.lineKind}
                  disabled={bookBusy}
                  onChange={(e) => {
                    const lineKind =
                      e.target.value === 'narration' ? 'narration' : 'dialogue'
                    setLines((prev) =>
                      prev.map((item, i) =>
                        i === index ? { ...item, lineKind } : item,
                      ),
                    )
                  }}
                >
                  <option value="dialogue">对话</option>
                  <option value="narration">旁白</option>
                </select>
                <button
                  type="button"
                  className="ghost"
                  disabled={bookBusy}
                  onClick={() =>
                    setLines((prev) => prev.filter((_, i) => i !== index))
                  }
                >
                  删
                </button>
              </div>
            ))}
            <button
              type="button"
              className="ghost"
              disabled={bookBusy}
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    id: `manual-${Date.now()}`,
                    role: 'Student',
                    text: '',
                    lineKind: 'dialogue',
                    pageSeq: null,
                    bbox: null,
                  },
                ])
              }
            >
              手工加一句
            </button>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            disabled={locked || lines.length === 0}
            onClick={() => void onConfirm()}
          >
            {importing ? '入库中…' : '确认入库（当前课）'}
          </button>
        </div>
      </div>
    </div>
  )
}

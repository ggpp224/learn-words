import { useState } from 'react'
import { useEnScriptStore } from '@/store/enScriptStore'
import { EnLessonImportModal } from '@/views/EnLessonImportModal'

interface EnScriptLibraryProps {
  /** Extra hint under the title. */
  hint?: string
}

/**
 * Shared English lesson library: one import for dialogue + tap-read + shadowing.
 */
export function EnScriptLibrary({ hint }: EnScriptLibraryProps) {
  const scripts = useEnScriptStore((s) => s.scripts)
  const selectedId = useEnScriptStore((s) => s.selectedId)
  const select = useEnScriptStore((s) => s.select)
  const remove = useEnScriptStore((s) => s.remove)
  const clearAll = useEnScriptStore((s) => s.clearAll)
  const load = useEnScriptStore((s) => s.load)
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const onClearAll = async () => {
    if (
      !window.confirm(
        '清空全部已导入英语课文（台词与课页）？点读 / 跟读 / 对话将共用这份数据。',
      )
    ) {
      return
    }
    setBusy(true)
    try {
      await clearAll()
    } finally {
      setBusy(false)
    }
  }

  return (
    <aside className="en-script-list">
      <h2>课文库</h2>
      <p className="muted en-script-hint">
        {hint ??
          '导入一次即可：点读朗读、跟读与对话共用。整本导入会先清空旧数据。'}
      </p>
      <div className="toolbar en-script-toolbar">
        <button type="button" disabled={busy} onClick={() => setImportOpen(true)}>
          导入课文
        </button>
        <button
          type="button"
          className="ghost"
          disabled={busy || scripts.length === 0}
          onClick={() => void onClearAll()}
        >
          清空
        </button>
      </div>
      {scripts.length === 0 && (
        <p className="muted">还没有课文。请整本导入或选择课页。</p>
      )}
      <ul>
        {scripts.map((script) => (
          <li key={script.id}>
            <button
              type="button"
              className={
                script.id === selectedId
                  ? 'en-script-item active'
                  : 'en-script-item'
              }
              onClick={() => void select(script.id)}
            >
              <strong>{script.title}</strong>
              <span className="muted">
                {script.lineCount} 句
                {script.unit != null ? ` · U${script.unit}` : ''}
                {script.lesson != null ? ` L${script.lesson}` : ''}
              </span>
            </button>
            <button
              type="button"
              className="ghost danger-text"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`删除「${script.title}」？`)) {
                  void remove(script.id)
                }
              }}
            >
              删
            </button>
          </li>
        ))}
      </ul>
      {importOpen && (
        <EnLessonImportModal
          onClose={() => setImportOpen(false)}
          onImported={() => void load()}
        />
      )}
    </aside>
  )
}

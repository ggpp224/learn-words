import { useEffect, useId, useState } from 'react'

interface CreateWordbookModalProps {
  onClose: () => void
  onCreate: (name: string) => Promise<void>
}

export function CreateWordbookModal({
  onClose,
  onCreate,
}: CreateWordbookModalProps) {
  const titleId = useId()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('请输入生字库名称')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onCreate(trimmed)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <h2 id={titleId}>新建自定义生字库</h2>
          <button type="button" className="ghost" onClick={onClose}>
            关闭
          </button>
        </header>
        <div className="modal-body">
          <label className="filter-field">
            <span>名称</span>
            <input
              autoFocus
              value={name}
              placeholder="例如：三年级上册生字"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void submit()
                }
              }}
            />
          </label>
          {error && <p className="error">{error}</p>}
        </div>
        <footer className="modal-footer">
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => void submit()}
          >
            {busy ? '创建中…' : '创建'}
          </button>
        </footer>
      </div>
    </div>
  )
}

interface ConfirmDeleteModalProps {
  wordbookName: string
  onClose: () => void
  onConfirm: () => Promise<void>
}

export function ConfirmDeleteModal({
  wordbookName,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setError(null)
  }, [wordbookName])

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal-header">
          <h2 id={titleId}>删除生字库</h2>
          <button type="button" className="ghost" onClick={onClose}>
            关闭
          </button>
        </header>
        <div className="modal-body">
          <p>
            确定删除「{wordbookName}」吗？其中的生字词与相关错字记录将一并删除，且不可恢复。
          </p>
          {error && <p className="error">{error}</p>}
        </div>
        <footer className="modal-footer">
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void onConfirm()
                .then(() => onClose())
                .catch((err) => {
                  setError(err instanceof Error ? err.message : '删除失败')
                  setBusy(false)
                })
            }}
          >
            {busy ? '删除中…' : '确认删除'}
          </button>
        </footer>
      </div>
    </div>
  )
}

import { useEffect } from 'react'
import { useWordBankStore } from '@/store/wordBankStore'
import { useDictationStore } from '@/store/dictationStore'

interface WordBankPageProps {
  onStartDictation: () => void
}

export function WordBankPage({ onStartDictation }: WordBankPageProps) {
  const {
    wordbooks,
    selectedWordbookId,
    loading,
    error,
    load,
    selectWordbook,
  } = useWordBankStore()
  const startFromWordbook = useDictationStore((s) => s.startFromWordbook)

  useEffect(() => {
    void load()
  }, [load])

  const selected = wordbooks.find((book) => book.id === selectedWordbookId)

  return (
    <section className="page">
      <header className="page-header">
        <h1>词库</h1>
        <p>选择词库后开始默写。首次启动会自动导入 CET 样例词库。</p>
      </header>

      {loading && <p className="muted">加载中…</p>}
      {error && <p className="error">{error}</p>}

      <div className="wordbook-list">
        {wordbooks.map((book) => (
          <button
            key={book.id}
            type="button"
            className={
              book.id === selectedWordbookId
                ? 'wordbook-item active'
                : 'wordbook-item'
            }
            onClick={() => selectWordbook(book.id)}
          >
            <span className="wordbook-name">{book.name}</span>
            <span className="wordbook-meta">{book.wordCount} 词</span>
          </button>
        ))}
      </div>

      {selected && (
        <div className="actions">
          <button
            type="button"
            className="primary"
            onClick={() => {
              onStartDictation()
              void startFromWordbook(selected.id)
            }}
          >
            开始默写「{selected.name}」
          </button>
        </div>
      )}
    </section>
  )
}

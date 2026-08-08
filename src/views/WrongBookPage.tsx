import { useEffect } from 'react'
import { useWrongBookStore } from '@/store/wrongBookStore'
import { useDictationStore } from '@/store/dictationStore'

interface WrongBookPageProps {
  onStartReview: () => void
}

export function WrongBookPage({ onStartReview }: WrongBookPageProps) {
  const { items, loading, error, load } = useWrongBookStore()
  const startFromWrongBook = useDictationStore((s) => s.startFromWrongBook)

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className="page">
      <header className="page-header">
        <h1>错词本</h1>
        <p>记录默写错误的拼写与正确答案，便于对比；可一键进入错词复习。</p>
      </header>

      <div className="actions">
        <button
          type="button"
          className="primary"
          disabled={items.length === 0}
          onClick={() => {
            onStartReview()
            void startFromWrongBook()
          }}
        >
          复习错词
        </button>
        <button type="button" onClick={() => void load()}>
          刷新
        </button>
      </div>

      {loading && <p className="muted">加载中…</p>}
      {error && <p className="error">{error}</p>}

      {!loading && items.length === 0 && (
        <p className="muted">暂无错词。默写答错或点「不会」后会出现在这里。</p>
      )}

      {items.length > 0 && (
        <table className="wrong-table">
          <thead>
            <tr>
              <th>单词</th>
              <th>错误拼写</th>
              <th>音标</th>
              <th>释义</th>
              <th>错误频次</th>
              <th>最近错误</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.wordId}>
                <td className="spelling">{item.spelling}</td>
                <td className="wrong-input">
                  {item.lastWrongInput ? item.lastWrongInput : '（不会）'}
                </td>
                <td>{item.phonetic ?? '—'}</td>
                <td>{item.meaning}</td>
                <td className="count">{item.wrongCount}</td>
                <td>{new Date(item.lastWrongAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

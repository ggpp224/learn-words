import { useEffect } from 'react'
import { useWrongBookStore } from '@/store/wrongBookStore'
import { useDictationStore } from '@/store/dictationStore'
import { useNavStore } from '@/store/navStore'

interface WrongBookPageProps {
  onStartReview: () => void
}

export function WrongBookPage({ onStartReview }: WrongBookPageProps) {
  const subject = useNavStore((s) => s.subject)
  const { items, loading, error, load } = useWrongBookStore()
  const startFromWrongBook = useDictationStore((s) => s.startFromWrongBook)

  useEffect(() => {
    void load()
  }, [load, subject])

  const title = subject === 'zh' ? '错字本' : '错词本'
  const spellingHeader = subject === 'zh' ? '正字' : '单词'
  const wrongHeader = subject === 'zh' ? '错误书写' : '错误拼写'
  const phoneticHeader = subject === 'zh' ? '拼音' : '音标'

  return (
    <section className="page">
      <header className="page-header">
        <h1>{title}</h1>
        <p>
          {subject === 'zh'
            ? '记录默写错误的汉字/词语与正确答案，便于对比；可一键进入错字复习。'
            : '记录默写错误的拼写与正确答案，便于对比；可一键进入错词复习。'}
        </p>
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
          复习{title.replace('本', '')}
        </button>
        <button type="button" onClick={() => void load()}>
          刷新
        </button>
      </div>

      {loading && <p className="muted">加载中…</p>}
      {error && <p className="error">{error}</p>}

      {!loading && items.length === 0 && (
        <p className="muted">
          暂无{title.replace('本', '')}
          。默写答错或点「不会」后会出现在这里。
        </p>
      )}

      {items.length > 0 && (
        <table className="wrong-table">
          <thead>
            <tr>
              <th>{spellingHeader}</th>
              <th>{wrongHeader}</th>
              <th>{phoneticHeader}</th>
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

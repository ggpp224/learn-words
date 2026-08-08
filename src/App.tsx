import { useState } from 'react'
import { WordBankPage } from '@/views/WordBankPage'
import { DictationPage } from '@/views/DictationPage'
import { WrongBookPage } from '@/views/WrongBookPage'

type Tab = 'wordbank' | 'dictation' | 'wrongbook'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'wordbank', label: '词库' },
  { id: 'dictation', label: '默写' },
  { id: 'wrongbook', label: '错词本' },
]

export function App() {
  const [tab, setTab] = useState<Tab>('wordbank')

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">LW</span>
          <div>
            <strong>Learn Words</strong>
            <p>本地默写</p>
          </div>
        </div>
        <nav className="nav">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? 'nav-item active' : 'nav-item'}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="main">
        {tab === 'wordbank' && (
          <WordBankPage onStartDictation={() => setTab('dictation')} />
        )}
        {tab === 'dictation' && <DictationPage />}
        {tab === 'wrongbook' && (
          <WrongBookPage onStartReview={() => setTab('dictation')} />
        )}
      </main>
    </div>
  )
}

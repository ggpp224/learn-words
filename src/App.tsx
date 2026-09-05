import { useEffect } from 'react'
import { WordBankPage } from '@/views/WordBankPage'
import { DictationPage } from '@/views/DictationPage'
import { WrongBookPage } from '@/views/WrongBookPage'
import { useNavStore, type AppTab } from '@/store/navStore'
import { useWordBankStore } from '@/store/wordBankStore'
import { useWrongBookStore } from '@/store/wrongBookStore'
import { useDictationStore } from '@/store/dictationStore'
import type { Subject } from '@/shared/ipc'

const SUBJECTS: Array<{ id: Subject; label: string }> = [
  { id: 'en', label: '英语' },
  { id: 'zh', label: '语文' },
]

const TABS: Array<{ id: AppTab; labelEn: string; labelZh: string }> = [
  { id: 'wordbank', labelEn: '词库', labelZh: '生字词库' },
  { id: 'dictation', labelEn: '默写', labelZh: '默写' },
  { id: 'wrongbook', labelEn: '错词本', labelZh: '错字本' },
]

export function App() {
  const subject = useNavStore((s) => s.subject)
  const tab = useNavStore((s) => s.tab)
  const setSubject = useNavStore((s) => s.setSubject)
  const setTab = useNavStore((s) => s.setTab)
  const syncWordBankSubject = useWordBankStore((s) => s.setSubject)
  const syncWrongBookSubject = useWrongBookStore((s) => s.setSubject)
  const syncDictationSubject = useDictationStore((s) => s.setSubject)

  useEffect(() => {
    syncDictationSubject(subject)
    void syncWordBankSubject(subject)
    void syncWrongBookSubject(subject)
  }, [subject, syncWordBankSubject, syncWrongBookSubject, syncDictationSubject])

  const onSelectSubject = (next: Subject) => {
    if (next === subject) {
      return
    }
    useDictationStore.getState().stop()
    setSubject(next)
  }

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
        <nav className="nav nav-tree">
          {SUBJECTS.map((item) => {
            const open = subject === item.id
            return (
              <div key={item.id} className="nav-group">
                <button
                  type="button"
                  className={open ? 'nav-subject active' : 'nav-subject'}
                  onClick={() => onSelectSubject(item.id)}
                  aria-expanded={open}
                >
                  {item.label}
                </button>
                {open && (
                  <div className="nav-children">
                    {TABS.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        className={
                          tab === child.id ? 'nav-item active' : 'nav-item'
                        }
                        onClick={() => setTab(child.id)}
                      >
                        {subject === 'zh' ? child.labelZh : child.labelEn}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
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

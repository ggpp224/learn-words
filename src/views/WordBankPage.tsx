import { useEffect } from 'react'
import {
  CHINESE_WORDBOOK_NAME,
  useWordBankStore,
} from '@/store/wordBankStore'
import { useDictationStore } from '@/store/dictationStore'
import { useNavStore } from '@/store/navStore'
import type { EntryKind } from '@/shared/ipc'

interface WordBankPageProps {
  onStartDictation: () => void
}

const GRADE_LABEL: Record<number, string> = {
  1: '一年级',
  2: '二年级',
  3: '三年级',
  4: '四年级',
  5: '五年级',
  6: '六年级',
}

const TERM_LABEL: Record<number, string> = {
  1: '上册',
  2: '下册',
}

function SelectField(props: {
  label: string
  value: number | null | undefined
  options: number[]
  optionLabel: (n: number) => string
  onChange: (value: number | null) => void
  disabled?: boolean
}) {
  return (
    <label className="filter-field">
      <span>{props.label}</span>
      <select
        value={props.value ?? ''}
        disabled={props.disabled || props.options.length === 0}
        onChange={(event) => {
          const raw = event.target.value
          props.onChange(raw === '' ? null : Number(raw))
        }}
      >
        <option value="">全部</option>
        {props.options.map((n) => (
          <option key={n} value={n}>
            {props.optionLabel(n)}
          </option>
        ))}
      </select>
    </label>
  )
}

export function WordBankPage({ onStartDictation }: WordBankPageProps) {
  const subject = useNavStore((s) => s.subject)
  const {
    wordbooks,
    selectedWordbookId,
    filter,
    filteredCount,
    loading,
    error,
    load,
    selectWordbook,
    setFilter,
    clearFilter,
    isScopedBook,
    availableGrades,
    availableTerms,
    availableUnits,
    availableLessons,
  } = useWordBankStore()
  const startFromWordbook = useDictationStore((s) => s.startFromWordbook)

  useEffect(() => {
    void load()
  }, [load, subject])

  const selected = wordbooks.find((book) => book.id === selectedWordbookId)
  const scoped = isScopedBook()
  const isChinese = selected?.name === CHINESE_WORDBOOK_NAME
  const unitLabel = isChinese
    ? (n: number) => `第${n}单元`
    : (n: number) => `Unit ${n}`
  const lessonLabel = isChinese
    ? (n: number) => `第${n}课`
    : (n: number) => `Lesson ${n}`
  const countUnit = subject === 'zh' ? '字/词' : '词'

  return (
    <section className="page">
      <header className="page-header">
        <h1>{subject === 'zh' ? '生字词库' : '词库'}</h1>
        <p>
          {subject === 'zh'
            ? '选择统编版语文词库，可按年级、册、单元、课节与生字/生词筛选后开始默写。'
            : '选择词库开始默写。北师大词库可按年级、册、单元、课节筛选。'}
        </p>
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
            onClick={() => void selectWordbook(book.id)}
          >
            <span className="wordbook-name">{book.name}</span>
            <span className="wordbook-meta">
              {book.wordCount} {countUnit}
            </span>
          </button>
        ))}
      </div>

      {selected && scoped && (
        <div className="scope-filters">
          <SelectField
            label="年级"
            value={filter.grade}
            options={availableGrades()}
            optionLabel={(n) => GRADE_LABEL[n] ?? `${n}年级`}
            onChange={(grade) => void setFilter({ grade })}
          />
          <SelectField
            label="册"
            value={filter.term}
            options={availableTerms()}
            optionLabel={(n) => TERM_LABEL[n] ?? `第${n}册`}
            onChange={(term) => void setFilter({ term })}
            disabled={filter.grade == null}
          />
          <SelectField
            label="单元"
            value={filter.unit}
            options={availableUnits()}
            optionLabel={unitLabel}
            onChange={(unit) => void setFilter({ unit })}
            disabled={filter.term == null}
          />
          <SelectField
            label="课节"
            value={filter.lesson}
            options={availableLessons()}
            optionLabel={lessonLabel}
            onChange={(lesson) => void setFilter({ lesson })}
            disabled={filter.unit == null}
          />
          {isChinese && (
            <label className="filter-field">
              <span>类型</span>
              <select
                value={filter.entryKind ?? ''}
                onChange={(event) => {
                  const raw = event.target.value
                  const entryKind =
                    raw === 'char' || raw === 'word'
                      ? (raw as EntryKind)
                      : null
                  void setFilter({ entryKind })
                }}
              >
                <option value="">全部</option>
                <option value="char">生字</option>
                <option value="word">生词</option>
              </select>
            </label>
          )}
          <button type="button" className="ghost" onClick={() => clearFilter()}>
            重置筛选
          </button>
          <p className="filter-count">
            当前范围：{filteredCount} {countUnit}
          </p>
        </div>
      )}

      {selected && (
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={filteredCount === 0}
            onClick={() => {
              onStartDictation()
              void startFromWordbook(
                selected.id,
                scoped ? filter : undefined,
              )
            }}
          >
            开始默写「{selected.name}」
            {scoped ? `（${filteredCount} ${countUnit}）` : ''}
          </button>
        </div>
      )}
    </section>
  )
}

import { useEffect } from 'react'
import { useWordBankStore } from '@/store/wordBankStore'
import { useDictationStore } from '@/store/dictationStore'

interface WordBankPageProps {
  onStartDictation: () => void
}

const GRADE_LABEL: Record<number, string> = {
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
  }, [load])

  const selected = wordbooks.find((book) => book.id === selectedWordbookId)
  const scoped = isScopedBook()

  return (
    <section className="page">
      <header className="page-header">
        <h1>词库</h1>
        <p>
          选择词库开始默写。北师大词库可按年级、册、单元、课节筛选。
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
            <span className="wordbook-meta">{book.wordCount} 词</span>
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
            optionLabel={(n) => `Unit ${n}`}
            onChange={(unit) => void setFilter({ unit })}
            disabled={filter.term == null}
          />
          <SelectField
            label="课节"
            value={filter.lesson}
            options={availableLessons()}
            optionLabel={(n) => `Lesson ${n}`}
            onChange={(lesson) => void setFilter({ lesson })}
            disabled={filter.unit == null}
          />
          <button type="button" className="ghost" onClick={() => clearFilter()}>
            重置筛选
          </button>
          <p className="filter-count">当前范围：{filteredCount} 词</p>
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
            {scoped ? `（${filteredCount} 词）` : ''}
          </button>
        </div>
      )}
    </section>
  )
}

import { useEffect, useState } from 'react'
import {
  CHINESE_WORDBOOK_NAME,
  useWordBankStore,
} from '@/store/wordBankStore'
import { useDictationStore } from '@/store/dictationStore'
import { useNavStore } from '@/store/navStore'
import type { EntryKind } from '@/shared/ipc'
import { MarkedImportModal } from '@/views/MarkedImportModal'
import {
  ConfirmDeleteModal,
  CreateWordbookModal,
} from '@/views/WordbookModals'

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
    createCustomWordbook,
    deleteSelectedWordbook,
    importEntries,
    isScopedBook,
    isCustomBook,
    availableGrades,
    availableTerms,
    availableUnits,
    availableLessons,
  } = useWordBankStore()
  const startFromWordbook = useDictationStore((s) => s.startFromWordbook)
  const [showCreate, setShowCreate] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importNotice, setImportNotice] = useState<string | null>(null)

  useEffect(() => {
    void load()
  }, [load, subject])

  const selected = wordbooks.find((book) => book.id === selectedWordbookId)
  const scoped = isScopedBook()
  const custom = isCustomBook()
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
            ? '可使用统编版词库，或新建自定义生字库：上传圈/划线照片识别后入库，再开始默写。'
            : '选择词库开始默写。北师大词库可按年级、册、单元、课节筛选。'}
        </p>
      </header>

      {loading && <p className="muted">加载中…</p>}
      {error && <p className="error">{error}</p>}
      {importNotice && <p className="ok">{importNotice}</p>}

      {subject === 'zh' && (
        <div className="actions actions-inline">
          <button
            type="button"
            className="primary"
            onClick={() => setShowCreate(true)}
          >
            新建生字库
          </button>
        </div>
      )}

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
            <span className="wordbook-name">
              {book.name}
              {book.origin === 'custom' && (
                <span className="wordbook-badge">自定义</span>
              )}
            </span>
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

      {selected && custom && (
        <div className="actions actions-inline">
          <button
            type="button"
            className="primary"
            onClick={() => {
              setImportNotice(null)
              setShowImport(true)
            }}
          >
            上传图片识字
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => setShowDelete(true)}
          >
            删除生字库
          </button>
          <p className="filter-count">
            当前：{filteredCount} {countUnit}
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
            {scoped || custom ? `（${filteredCount} ${countUnit}）` : ''}
          </button>
        </div>
      )}

      {showCreate && (
        <CreateWordbookModal
          onClose={() => setShowCreate(false)}
          onCreate={async (name) => {
            await createCustomWordbook(name)
          }}
        />
      )}

      {showDelete && selected && (
        <ConfirmDeleteModal
          wordbookName={selected.name}
          onClose={() => setShowDelete(false)}
          onConfirm={async () => {
            await deleteSelectedWordbook()
          }}
        />
      )}

      {showImport && selected && (
        <MarkedImportModal
          wordbookName={selected.name}
          onClose={() => setShowImport(false)}
          onImport={async (entries) => {
            const result = await importEntries(entries)
            setImportNotice(
              `已入库 ${result.imported} 个，跳过重复 ${result.skipped} 个`,
            )
          }}
        />
      )}
    </section>
  )
}

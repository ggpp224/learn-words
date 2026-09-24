import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import {
  enrichChineseImportEntry,
  isPlaceholderMeaning,
} from '../../src/domain/ChineseImportEnricher'

export type Subject = 'en' | 'zh'
export type EntryKind = 'char' | 'word'
export type WordbookOrigin = 'seed' | 'custom'

export interface WordRow {
  id: number
  wordbook_id: number
  spelling: string
  phonetic: string | null
  meaning: string
  grade: number | null
  term: number | null
  unit: number | null
  lesson: number | null
  unit_title: string | null
  entry_kind: string | null
}

export interface WordbookRow {
  id: number
  name: string
  created_at: number
  subject: Subject
  origin: WordbookOrigin
}

export interface WrongWordRow {
  word_id: number
  wrong_count: number
  last_wrong_at: number
  last_wrong_input: string | null
  spelling: string
  phonetic: string | null
  meaning: string
}

export interface WordListFilter {
  grade?: number | null
  term?: number | null
  unit?: number | null
  lesson?: number | null
  entryKind?: EntryKind | null
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS wordbooks (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  subject TEXT NOT NULL DEFAULT 'en',
  origin TEXT NOT NULL DEFAULT 'seed'
);

CREATE TABLE IF NOT EXISTS words (
  id INTEGER PRIMARY KEY,
  wordbook_id INTEGER NOT NULL REFERENCES wordbooks(id),
  spelling TEXT NOT NULL,
  phonetic TEXT,
  meaning TEXT NOT NULL,
  grade INTEGER,
  term INTEGER,
  unit INTEGER,
  lesson INTEGER,
  unit_title TEXT,
  entry_kind TEXT
);

CREATE TABLE IF NOT EXISTS wrong_words (
  word_id INTEGER PRIMARY KEY REFERENCES words(id),
  wrong_count INTEGER NOT NULL DEFAULT 0,
  last_wrong_at INTEGER NOT NULL,
  last_wrong_input TEXT
);

CREATE TABLE IF NOT EXISTS en_scripts (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  grade INTEGER,
  term INTEGER,
  unit INTEGER,
  lesson INTEGER,
  unit_title TEXT,
  origin TEXT NOT NULL DEFAULT 'custom',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS en_lines (
  id INTEGER PRIMARY KEY,
  script_id INTEGER NOT NULL REFERENCES en_scripts(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  line_kind TEXT NOT NULL DEFAULT 'dialogue',
  page_seq INTEGER,
  bbox_json TEXT
);

CREATE TABLE IF NOT EXISTS en_script_pages (
  id INTEGER PRIMARY KEY,
  script_id INTEGER NOT NULL REFERENCES en_scripts(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  file_path TEXT NOT NULL
);
`

export class SqliteRepos {
  private readonly db: Database.Database

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    this.db = new Database(dbPath)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('foreign_keys = ON')
    this.recoverPartialWordsMigration()
    this.db.exec(SCHEMA)
    this.migrate()
  }

  private migrate(): void {
    const wrongCols = this.db
      .prepare(`PRAGMA table_info(wrong_words)`)
      .all() as Array<{ name: string }>
    const wrongNames = new Set(wrongCols.map((c) => c.name))
    if (!wrongNames.has('last_wrong_input')) {
      this.db.exec(
        `ALTER TABLE wrong_words ADD COLUMN last_wrong_input TEXT`,
      )
    }

    const bookCols = this.db
      .prepare(`PRAGMA table_info(wordbooks)`)
      .all() as Array<{ name: string }>
    const bookNames = new Set(bookCols.map((c) => c.name))
    if (!bookNames.has('subject')) {
      this.db.exec(
        `ALTER TABLE wordbooks ADD COLUMN subject TEXT NOT NULL DEFAULT 'en'`,
      )
    }
    if (!bookNames.has('origin')) {
      this.db.exec(
        `ALTER TABLE wordbooks ADD COLUMN origin TEXT NOT NULL DEFAULT 'seed'`,
      )
    }

    if (!this.tableExists('words')) {
      this.db.exec(`
        CREATE TABLE words (
          id INTEGER PRIMARY KEY,
          wordbook_id INTEGER NOT NULL REFERENCES wordbooks(id),
          spelling TEXT NOT NULL,
          phonetic TEXT,
          meaning TEXT NOT NULL,
          grade INTEGER,
          term INTEGER,
          unit INTEGER,
          lesson INTEGER,
          unit_title TEXT,
          entry_kind TEXT
        );
      `)
    }

    const wordCols = this.db
      .prepare(`PRAGMA table_info(words)`)
      .all() as Array<{ name: string }>
    const wordNames = new Set(wordCols.map((c) => c.name))
    for (const column of [
      'grade',
      'term',
      'unit',
      'lesson',
      'unit_title',
      'entry_kind',
    ] as const) {
      if (!wordNames.has(column)) {
        const type =
          column === 'unit_title' || column === 'entry_kind' ? 'TEXT' : 'INTEGER'
        this.db.exec(`ALTER TABLE words ADD COLUMN ${column} ${type}`)
      }
    }

    const indexes = this.db
      .prepare(`PRAGMA index_list(words)`)
      .all() as Array<{ name: string; unique: number; origin: string }>
    const hasLegacyUnique = indexes.some(
      (idx) =>
        idx.unique === 1 &&
        idx.origin === 'u' &&
        idx.name.startsWith('sqlite_autoindex_words'),
    )
    if (hasLegacyUnique) {
      this.rebuildWordsWithoutLegacyUnique()
    }

    // Recreate scope unique index to include entry_kind.
    this.db.exec(`DROP INDEX IF EXISTS words_scope_spelling`)
    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS words_scope_spelling
      ON words (
        wordbook_id,
        IFNULL(grade, 0),
        IFNULL(term, 0),
        IFNULL(unit, 0),
        IFNULL(lesson, 0),
        IFNULL(entry_kind, ''),
        spelling
      );
    `)

    if (this.tableExists('en_lines')) {
      const enLineCols = this.db
        .prepare(`PRAGMA table_info(en_lines)`)
        .all() as Array<{ name: string }>
      const enLineNames = new Set(enLineCols.map((c) => c.name))
      if (!enLineNames.has('page_seq')) {
        this.db.exec(`ALTER TABLE en_lines ADD COLUMN page_seq INTEGER`)
      }
      if (!enLineNames.has('bbox_json')) {
        this.db.exec(`ALTER TABLE en_lines ADD COLUMN bbox_json TEXT`)
      }
    }
  }

  private tableExists(name: string): boolean {
    const row = this.db
      .prepare(
        `SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`,
      )
      .get(name) as { ok: number } | undefined
    return Boolean(row)
  }

  private recoverPartialWordsMigration(): void {
    const hasMigrated = this.tableExists('words_migrated')
    if (!hasMigrated) {
      return
    }

    const hasWords = this.tableExists('words')
    this.db.pragma('foreign_keys = OFF')
    try {
      if (!hasWords) {
        this.db.exec(`ALTER TABLE words_migrated RENAME TO words`)
        return
      }

      const wordsCount = (
        this.db.prepare(`SELECT COUNT(*) AS c FROM words`).get() as {
          c: number
        }
      ).c
      const migratedCount = (
        this.db.prepare(`SELECT COUNT(*) AS c FROM words_migrated`).get() as {
          c: number
        }
      ).c

      if (wordsCount === 0 && migratedCount > 0) {
        this.db.exec(`DROP TABLE words`)
        this.db.exec(`ALTER TABLE words_migrated RENAME TO words`)
        return
      }

      this.db.exec(`DROP TABLE words_migrated`)
    } finally {
      this.db.pragma('foreign_keys = ON')
    }
  }

  private rebuildWordsWithoutLegacyUnique(): void {
    this.db.exec(`DROP INDEX IF EXISTS words_scope_spelling`)
    this.db.pragma('foreign_keys = OFF')
    try {
      this.db.exec('BEGIN')
      this.db.exec(`DROP TABLE IF EXISTS words_migrated`)

      this.db.exec(`
        CREATE TABLE words_migrated (
          id INTEGER PRIMARY KEY,
          wordbook_id INTEGER NOT NULL,
          spelling TEXT NOT NULL,
          phonetic TEXT,
          meaning TEXT NOT NULL,
          grade INTEGER,
          term INTEGER,
          unit INTEGER,
          lesson INTEGER,
          unit_title TEXT,
          entry_kind TEXT
        );
      `)

      const cols = this.db
        .prepare(`PRAGMA table_info(words)`)
        .all() as Array<{ name: string }>
      const names = new Set(cols.map((c) => c.name))
      const pick = (name: string, fallback = 'NULL') =>
        names.has(name) ? name : fallback

      this.db.exec(`
        INSERT INTO words_migrated (
          id, wordbook_id, spelling, phonetic, meaning,
          grade, term, unit, lesson, unit_title, entry_kind
        )
        SELECT
          id,
          wordbook_id,
          spelling,
          phonetic,
          meaning,
          ${pick('grade')},
          ${pick('term')},
          ${pick('unit')},
          ${pick('lesson')},
          ${pick('unit_title')},
          ${pick('entry_kind')}
        FROM words;
        DROP TABLE words;
        ALTER TABLE words_migrated RENAME TO words;
      `)

      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {
        // ignore
      }
      throw error
    } finally {
      this.db.pragma('foreign_keys = ON')
    }
  }

  close(): void {
    this.db.close()
  }

  countWordsByBook(wordbookId: number): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS c FROM words WHERE wordbook_id = ?`)
      .get(wordbookId) as { c: number }
    return row.c
  }

  listWordbooks(
    subject?: Subject | null,
  ): Array<WordbookRow & { word_count: number }> {
    if (subject) {
      return this.db
        .prepare(
          `
          SELECT wb.id, wb.name, wb.created_at, wb.subject, wb.origin,
                 COUNT(w.id) AS word_count
          FROM wordbooks wb
          LEFT JOIN words w ON w.wordbook_id = wb.id
          WHERE wb.subject = ?
          GROUP BY wb.id
          ORDER BY wb.origin DESC, wb.id
          `,
        )
        .all(subject) as Array<WordbookRow & { word_count: number }>
    }
    return this.db
      .prepare(
        `
        SELECT wb.id, wb.name, wb.created_at, wb.subject, wb.origin,
               COUNT(w.id) AS word_count
        FROM wordbooks wb
        LEFT JOIN words w ON w.wordbook_id = wb.id
        GROUP BY wb.id
        ORDER BY wb.origin DESC, wb.id
        `,
      )
      .all() as Array<WordbookRow & { word_count: number }>
  }

  findWordbookById(id: number): WordbookRow | undefined {
    return this.db
      .prepare(
        `SELECT id, name, created_at, subject, origin FROM wordbooks WHERE id = ?`,
      )
      .get(id) as WordbookRow | undefined
  }

  findWordbookByName(name: string): WordbookRow | undefined {
    return this.db
      .prepare(
        `SELECT id, name, created_at, subject, origin FROM wordbooks WHERE name = ?`,
      )
      .get(name) as WordbookRow | undefined
  }

  createWordbook(
    name: string,
    createdAt: number,
    subject: Subject = 'en',
    origin: WordbookOrigin = 'seed',
  ): WordbookRow {
    const trimmed = name.trim()
    if (!trimmed) {
      throw new Error('词库名称不能为空')
    }
    const result = this.db
      .prepare(
        `INSERT INTO wordbooks (name, created_at, subject, origin) VALUES (?, ?, ?, ?)`,
      )
      .run(trimmed, createdAt, subject, origin)
    return {
      id: Number(result.lastInsertRowid),
      name: trimmed,
      created_at: createdAt,
      subject,
      origin,
    }
  }

  /**
   * Delete a custom wordbook and its words / wrong-word rows.
   * Seed wordbooks cannot be deleted.
   */
  deleteWordbook(id: number): void {
    const book = this.findWordbookById(id)
    if (!book) {
      throw new Error('词库不存在')
    }
    if (book.origin !== 'custom') {
      throw new Error('内置词库不可删除')
    }

    const run = this.db.transaction(() => {
      this.db
        .prepare(
          `
          DELETE FROM wrong_words
          WHERE word_id IN (SELECT id FROM words WHERE wordbook_id = ?)
          `,
        )
        .run(id)
      this.db.prepare(`DELETE FROM words WHERE wordbook_id = ?`).run(id)
      this.db.prepare(`DELETE FROM wordbooks WHERE id = ?`).run(id)
    })
    run()
  }

  /**
   * Look up phonetic/meaning from existing zh wordbooks (seed preferred).
   * For a single character, may return a short compound as 组词释义.
   */
  findZhReferenceContent(
    spelling: string,
  ): { phonetic: string | null; meaning: string | null } | null {
    const target = spelling.trim()
    if (!target) {
      return null
    }

    const exact = this.db
      .prepare(
        `
        SELECT w.phonetic AS phonetic, w.meaning AS meaning
        FROM words w
        JOIN wordbooks b ON b.id = w.wordbook_id
        WHERE b.subject = 'zh' AND w.spelling = ?
        ORDER BY CASE b.origin WHEN 'seed' THEN 0 ELSE 1 END, w.id
        LIMIT 1
        `,
      )
      .get(target) as { phonetic: string | null; meaning: string } | undefined

    if (exact && !isPlaceholderMeaning(exact.meaning)) {
      return { phonetic: exact.phonetic, meaning: exact.meaning }
    }

    const hanOnly = target.replace(/[^\u4e00-\u9fff]/g, '')
    if (hanOnly.length === 1) {
      const compound = this.db
        .prepare(
          `
          SELECT w.spelling AS meaning
          FROM words w
          JOIN wordbooks b ON b.id = w.wordbook_id
          WHERE b.subject = 'zh'
            AND IFNULL(w.entry_kind, 'word') = 'word'
            AND instr(w.spelling, ?) > 0
            AND length(w.spelling) BETWEEN 2 AND 4
          ORDER BY CASE b.origin WHEN 'seed' THEN 0 ELSE 1 END,
                   length(w.spelling), w.id
          LIMIT 1
          `,
        )
        .get(hanOnly) as { meaning: string } | undefined
      if (compound?.meaning) {
        return {
          phonetic: exact?.phonetic ?? null,
          meaning: compound.meaning,
        }
      }
    }

    if (exact) {
      return { phonetic: exact.phonetic, meaning: exact.meaning }
    }
    return null
  }

  /**
   * Batch-insert into a custom wordbook. Returns how many rows were newly inserted.
   * Zh entries get phonetic / meaning enriched from references + pinyin.
   */
  importWords(
    wordbookId: number,
    entries: Array<{
      spelling: string
      phonetic?: string | null
      meaning?: string | null
      entryKind?: EntryKind | null
    }>,
  ): { imported: number; skipped: number } {
    const book = this.findWordbookById(wordbookId)
    if (!book) {
      throw new Error('词库不存在')
    }
    if (book.origin !== 'custom') {
      throw new Error('只能向自定义词库导入词条')
    }

    let imported = 0
    let skipped = 0
    const insert = this.db.transaction(() => {
      for (const entry of entries) {
        const spelling = entry.spelling.trim()
        if (!spelling) {
          skipped += 1
          continue
        }
        const enriched =
          book.subject === 'zh'
            ? enrichChineseImportEntry(
                entry,
                this.findZhReferenceContent(spelling),
              )
            : {
                spelling,
                phonetic: entry.phonetic ?? null,
                meaning: entry.meaning?.trim() || '（自定义）',
                entryKind: entry.entryKind ?? null,
              }
        const ok = this.insertWord({
          wordbookId,
          spelling: enriched.spelling,
          phonetic: enriched.phonetic,
          meaning: enriched.meaning,
          entryKind: enriched.entryKind,
        })
        if (ok) {
          imported += 1
        } else {
          skipped += 1
        }
      }
    })
    insert()
    return { imported, skipped }
  }

  /**
   * Fill missing phonetic / placeholder meaning for an existing custom zh book.
   */
  backfillCustomZhMetadata(wordbookId: number): number {
    const book = this.findWordbookById(wordbookId)
    if (!book || book.origin !== 'custom' || book.subject !== 'zh') {
      return 0
    }
    const rows = this.listWordsByBook(wordbookId)
    let updated = 0
    const run = this.db.transaction(() => {
      for (const row of rows) {
        const needsPhonetic = !row.phonetic?.trim()
        const needsMeaning = isPlaceholderMeaning(row.meaning)
        if (!needsPhonetic && !needsMeaning) {
          continue
        }
        const enriched = enrichChineseImportEntry(
          {
            spelling: row.spelling,
            phonetic: row.phonetic,
            meaning: row.meaning,
            entryKind: (row.entry_kind as EntryKind | null) ?? null,
          },
          this.findZhReferenceContent(row.spelling),
        )
        const patch: {
          wordbookId: number
          spelling: string
          entryKind: EntryKind | null
          phonetic?: string | null
          meaning?: string
        } = {
          wordbookId,
          spelling: row.spelling,
          entryKind: (row.entry_kind as EntryKind | null) ?? null,
        }
        if (needsPhonetic && enriched.phonetic) {
          patch.phonetic = enriched.phonetic
        }
        if (needsMeaning && !isPlaceholderMeaning(enriched.meaning)) {
          patch.meaning = enriched.meaning
        } else if (needsMeaning && enriched.meaning !== row.meaning) {
          patch.meaning = enriched.meaning
        }
        if (patch.phonetic === undefined && patch.meaning === undefined) {
          continue
        }
        if (this.updateWordContent(patch)) {
          updated += 1
        }
      }
    })
    run()
    return updated
  }

  insertWord(input: {
    wordbookId: number
    spelling: string
    phonetic: string | null
    meaning: string
    grade?: number | null
    term?: number | null
    unit?: number | null
    lesson?: number | null
    unitTitle?: string | null
    entryKind?: EntryKind | null
  }): boolean {
    const result = this.db
      .prepare(
        `
        INSERT OR IGNORE INTO words (
          wordbook_id, spelling, phonetic, meaning,
          grade, term, unit, lesson, unit_title, entry_kind
        )
        VALUES (
          @wordbookId, @spelling, @phonetic, @meaning,
          @grade, @term, @unit, @lesson, @unitTitle, @entryKind
        )
        `,
      )
      .run({
        wordbookId: input.wordbookId,
        spelling: input.spelling,
        phonetic: input.phonetic,
        meaning: input.meaning,
        grade: input.grade ?? null,
        term: input.term ?? null,
        unit: input.unit ?? null,
        lesson: input.lesson ?? null,
        unitTitle: input.unitTitle ?? null,
        entryKind: input.entryKind ?? null,
      })
    return result.changes > 0
  }

  /** Patch phonetic/meaning for an existing scoped word (seed repairs). */
  updateWordContent(input: {
    wordbookId: number
    spelling: string
    entryKind?: EntryKind | null
    grade?: number | null
    term?: number | null
    unit?: number | null
    lesson?: number | null
    phonetic?: string | null
    meaning?: string | null
  }): number {
    const sets: string[] = []
    const params: Record<string, string | number | null> = {
      wordbookId: input.wordbookId,
      spelling: input.spelling,
      entryKind: input.entryKind ?? null,
      grade: input.grade ?? null,
      term: input.term ?? null,
      unit: input.unit ?? null,
      lesson: input.lesson ?? null,
    }
    if (input.phonetic !== undefined) {
      sets.push('phonetic = @phonetic')
      params.phonetic = input.phonetic
    }
    if (input.meaning !== undefined) {
      sets.push('meaning = @meaning')
      params.meaning = input.meaning
    }
    if (sets.length === 0) {
      return 0
    }
    const result = this.db
      .prepare(
        `
        UPDATE words
        SET ${sets.join(', ')}
        WHERE wordbook_id = @wordbookId
          AND spelling = @spelling
          AND IFNULL(entry_kind, '') = IFNULL(@entryKind, '')
          AND IFNULL(grade, 0) = IFNULL(@grade, 0)
          AND IFNULL(term, 0) = IFNULL(@term, 0)
          AND IFNULL(unit, 0) = IFNULL(@unit, 0)
          AND IFNULL(lesson, 0) = IFNULL(@lesson, 0)
        `,
      )
      .run(params)
    return result.changes
  }

  listWordsByBook(
    wordbookId: number,
    filter: WordListFilter = {},
  ): WordRow[] {
    const clauses = ['wordbook_id = @wordbookId']
    const params: Record<string, number | string> = { wordbookId }

    if (filter.grade != null) {
      clauses.push('grade = @grade')
      params.grade = filter.grade
    }
    if (filter.term != null) {
      clauses.push('term = @term')
      params.term = filter.term
    }
    if (filter.unit != null) {
      clauses.push('unit = @unit')
      params.unit = filter.unit
    }
    if (filter.lesson != null) {
      clauses.push('lesson = @lesson')
      params.lesson = filter.lesson
    }
    if (filter.entryKind != null) {
      clauses.push('entry_kind = @entryKind')
      params.entryKind = filter.entryKind
    }

    return this.db
      .prepare(
        `
        SELECT id, wordbook_id, spelling, phonetic, meaning,
               grade, term, unit, lesson, unit_title, entry_kind
        FROM words
        WHERE ${clauses.join(' AND ')}
        ORDER BY
          IFNULL(grade, 0),
          IFNULL(term, 0),
          IFNULL(unit, 0),
          IFNULL(lesson, 0),
          IFNULL(entry_kind, ''),
          id
        `,
      )
      .all(params) as WordRow[]
  }

  listWrongReviewWords(subject?: Subject | null): WordRow[] {
    if (subject) {
      return this.db
        .prepare(
          `
          SELECT w.id, w.wordbook_id, w.spelling, w.phonetic, w.meaning,
                 w.grade, w.term, w.unit, w.lesson, w.unit_title, w.entry_kind
          FROM wrong_words ww
          JOIN words w ON w.id = ww.word_id
          JOIN wordbooks wb ON wb.id = w.wordbook_id
          WHERE wb.subject = ?
          ORDER BY ww.wrong_count DESC, ww.last_wrong_at DESC
          `,
        )
        .all(subject) as WordRow[]
    }
    return this.db
      .prepare(
        `
        SELECT w.id, w.wordbook_id, w.spelling, w.phonetic, w.meaning,
               w.grade, w.term, w.unit, w.lesson, w.unit_title, w.entry_kind
        FROM wrong_words ww
        JOIN words w ON w.id = ww.word_id
        ORDER BY ww.wrong_count DESC, ww.last_wrong_at DESC
        `,
      )
      .all() as WordRow[]
  }

  recordWrongWord(
    wordId: number,
    at: number,
    wrongInput: string | null = null,
  ): WrongWordRow {
    this.db
      .prepare(
        `
        INSERT INTO wrong_words (word_id, wrong_count, last_wrong_at, last_wrong_input)
        VALUES (?, 1, ?, ?)
        ON CONFLICT(word_id) DO UPDATE SET
          wrong_count = wrong_count + 1,
          last_wrong_at = excluded.last_wrong_at,
          last_wrong_input = excluded.last_wrong_input
        `,
      )
      .run(wordId, at, wrongInput)

    const row = this.db
      .prepare(
        `
        SELECT ww.word_id, ww.wrong_count, ww.last_wrong_at, ww.last_wrong_input,
               w.spelling, w.phonetic, w.meaning
        FROM wrong_words ww
        JOIN words w ON w.id = ww.word_id
        WHERE ww.word_id = ?
        `,
      )
      .get(wordId) as WrongWordRow | undefined

    if (!row) {
      throw new Error(`Failed to record wrong word: ${wordId}`)
    }
    return row
  }

  listWrongWords(subject?: Subject | null): WrongWordRow[] {
    if (subject) {
      return this.db
        .prepare(
          `
          SELECT ww.word_id, ww.wrong_count, ww.last_wrong_at, ww.last_wrong_input,
                 w.spelling, w.phonetic, w.meaning
          FROM wrong_words ww
          JOIN words w ON w.id = ww.word_id
          JOIN wordbooks wb ON wb.id = w.wordbook_id
          WHERE wb.subject = ?
          ORDER BY ww.wrong_count DESC, ww.last_wrong_at DESC
          `,
        )
        .all(subject) as WrongWordRow[]
    }
    return this.db
      .prepare(
        `
        SELECT ww.word_id, ww.wrong_count, ww.last_wrong_at, ww.last_wrong_input,
               w.spelling, w.phonetic, w.meaning
        FROM wrong_words ww
        JOIN words w ON w.id = ww.word_id
        ORDER BY ww.wrong_count DESC, ww.last_wrong_at DESC
        `,
      )
      .all() as WrongWordRow[]
  }

  listEnScripts(): EnScriptRow[] {
    return this.db
      .prepare(
        `
        SELECT s.id, s.title, s.grade, s.term, s.unit, s.lesson, s.unit_title,
               s.origin, s.created_at,
               (SELECT COUNT(*) FROM en_lines l WHERE l.script_id = s.id) AS line_count
        FROM en_scripts s
        ORDER BY IFNULL(s.grade, 0), IFNULL(s.term, 0), IFNULL(s.unit, 0),
                 IFNULL(s.lesson, 0), s.id
        `,
      )
      .all() as EnScriptRow[]
  }

  findEnScriptById(id: number): EnScriptRow | undefined {
    return this.db
      .prepare(
        `
        SELECT s.id, s.title, s.grade, s.term, s.unit, s.lesson, s.unit_title,
               s.origin, s.created_at,
               (SELECT COUNT(*) FROM en_lines l WHERE l.script_id = s.id) AS line_count
        FROM en_scripts s
        WHERE s.id = ?
        `,
      )
      .get(id) as EnScriptRow | undefined
  }

  listEnLinesByScript(scriptId: number): EnLineRow[] {
    return this.db
      .prepare(
        `
        SELECT id, script_id, seq, role, text, line_kind, page_seq, bbox_json
        FROM en_lines
        WHERE script_id = ?
        ORDER BY seq, id
        `,
      )
      .all(scriptId) as EnLineRow[]
  }

  listEnPagesByScript(scriptId: number): EnPageRow[] {
    return this.db
      .prepare(
        `
        SELECT id, script_id, seq, file_path
        FROM en_script_pages
        WHERE script_id = ?
        ORDER BY seq, id
        `,
      )
      .all(scriptId) as EnPageRow[]
  }

  findEnPageById(
    scriptId: number,
    pageId: number,
  ): EnPageRow | undefined {
    return this.db
      .prepare(
        `
        SELECT id, script_id, seq, file_path
        FROM en_script_pages
        WHERE script_id = ? AND id = ?
        `,
      )
      .get(scriptId, pageId) as EnPageRow | undefined
  }

  attachEnScriptPages(scriptId: number, pagePaths: string[]): number {
    const book = this.findEnScriptById(scriptId)
    if (!book) {
      throw new Error('课文剧本不存在')
    }
    const paths = [
      ...new Set(
        pagePaths
          .map((p) => String(p ?? '').trim())
          .filter((p) => p.length > 0),
      ),
    ]
    if (paths.length === 0) {
      throw new Error('请提供至少一张课页图片路径')
    }

    const insertPage = this.db.prepare(
      `
      INSERT INTO en_script_pages (script_id, seq, file_path)
      VALUES (@scriptId, @seq, @filePath)
      `,
    )
    const run = this.db.transaction(() => {
      this.db
        .prepare(`DELETE FROM en_script_pages WHERE script_id = ?`)
        .run(scriptId)
      paths.forEach((filePath, index) => {
        insertPage.run({
          scriptId,
          seq: index + 1,
          filePath,
        })
      })
    })
    run()
    return paths.length
  }

  importEnScript(input: {
    title: string
    grade?: number | null
    term?: number | null
    unit?: number | null
    lesson?: number | null
    unitTitle?: string | null
    lines: Array<{
      role: string
      text: string
      lineKind?: 'dialogue' | 'narration'
      pageSeq?: number | null
      bbox?: { x: number; y: number; w: number; h: number } | null
    }>
    pagePaths?: string[] | null
  }): { scriptId: number; lineCount: number; pageCount: number } {
    const title = input.title.trim() || 'Untitled lesson'
    const lines = input.lines
      .map((line) => ({
        role: String(line.role ?? '').trim() || 'Narrator',
        text: String(line.text ?? '').replace(/\s+/g, ' ').trim(),
        lineKind:
          line.lineKind === 'narration'
            ? ('narration' as const)
            : ('dialogue' as const),
        pageSeq: normalizeStoredPageSeq(line.pageSeq),
        bboxJson: serializeBBox(line.bbox),
      }))
      .filter((line) => line.text.length > 0)
    if (lines.length === 0) {
      throw new Error('剧本至少需要一句台词')
    }
    const pagePaths = [
      ...new Set(
        (input.pagePaths ?? [])
          .map((p) => String(p ?? '').trim())
          .filter((p) => p.length > 0),
      ),
    ]

    const insertScript = this.db.prepare(
      `
      INSERT INTO en_scripts (
        title, grade, term, unit, lesson, unit_title, origin, created_at
      ) VALUES (
        @title, @grade, @term, @unit, @lesson, @unitTitle, 'custom', @createdAt
      )
      `,
    )
    const insertLine = this.db.prepare(
      `
      INSERT INTO en_lines (
        script_id, seq, role, text, line_kind, page_seq, bbox_json
      ) VALUES (
        @scriptId, @seq, @role, @text, @lineKind, @pageSeq, @bboxJson
      )
      `,
    )
    const insertPage = this.db.prepare(
      `
      INSERT INTO en_script_pages (script_id, seq, file_path)
      VALUES (@scriptId, @seq, @filePath)
      `,
    )

    let scriptId = 0
    const run = this.db.transaction(() => {
      const result = insertScript.run({
        title,
        grade: input.grade ?? null,
        term: input.term ?? null,
        unit: input.unit ?? null,
        lesson: input.lesson ?? null,
        unitTitle: input.unitTitle ?? null,
        createdAt: Date.now(),
      })
      scriptId = Number(result.lastInsertRowid)
      lines.forEach((line, index) => {
        insertLine.run({
          scriptId,
          seq: index + 1,
          role: line.role,
          text: line.text,
          lineKind: line.lineKind,
          pageSeq: line.pageSeq,
          bboxJson: line.bboxJson,
        })
      })
      pagePaths.forEach((filePath, index) => {
        insertPage.run({
          scriptId,
          seq: index + 1,
          filePath,
        })
      })
    })
    run()
    return {
      scriptId,
      lineCount: lines.length,
      pageCount: pagePaths.length,
    }
  }

  deleteEnScript(scriptId: number): void {
    const book = this.findEnScriptById(scriptId)
    if (!book) {
      throw new Error('课文剧本不存在')
    }
    if (book.origin !== 'custom') {
      throw new Error('只能删除自定义课文剧本')
    }
    this.db.prepare(`DELETE FROM en_scripts WHERE id = ?`).run(scriptId)
  }

  /** Delete all custom English lesson scripts (lines/pages cascade). */
  clearAllCustomEnScripts(): number {
    const result = this.db
      .prepare(`DELETE FROM en_scripts WHERE origin = 'custom'`)
      .run()
    return result.changes
  }
}

export interface EnScriptRow {
  id: number
  title: string
  grade: number | null
  term: number | null
  unit: number | null
  lesson: number | null
  unit_title: string | null
  origin: WordbookOrigin
  created_at: number
  line_count: number
}

export interface EnLineRow {
  id: number
  script_id: number
  seq: number
  role: string
  text: string
  line_kind: string
  page_seq: number | null
  bbox_json: string | null
}

export interface EnPageRow {
  id: number
  script_id: number
  seq: number
  file_path: string
}

function normalizeStoredPageSeq(value: unknown): number | null {
  if (value == null || value === '') {
    return null
  }
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) {
    return null
  }
  return Math.floor(n)
}

function serializeBBox(
  bbox: { x: number; y: number; w: number; h: number } | null | undefined,
): string | null {
  if (!bbox) {
    return null
  }
  const x = Number(bbox.x)
  const y = Number(bbox.y)
  const w = Number(bbox.w)
  const h = Number(bbox.h)
  if (![x, y, w, h].every((n) => Number.isFinite(n))) {
    return null
  }
  if (w <= 0 || h <= 0) {
    return null
  }
  return JSON.stringify({ x, y, w, h })
}

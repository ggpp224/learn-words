import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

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
}

export interface WordbookRow {
  id: number
  name: string
  created_at: number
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
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS wordbooks (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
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
  unit_title TEXT
);

CREATE TABLE IF NOT EXISTS wrong_words (
  word_id INTEGER PRIMARY KEY REFERENCES words(id),
  wrong_count INTEGER NOT NULL DEFAULT 0,
  last_wrong_at INTEGER NOT NULL,
  last_wrong_input TEXT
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
    // Fix interrupted rebuild before CREATE TABLE IF NOT EXISTS words.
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
          unit_title TEXT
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
    ] as const) {
      if (!wordNames.has(column)) {
        const type = column === 'unit_title' ? 'TEXT' : 'INTEGER'
        this.db.exec(`ALTER TABLE words ADD COLUMN ${column} ${type}`)
      }
    }

    // Rebuild words table when legacy UNIQUE(wordbook_id, spelling) still exists.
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

    this.db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS words_scope_spelling
      ON words (
        wordbook_id,
        IFNULL(grade, 0),
        IFNULL(term, 0),
        IFNULL(unit, 0),
        IFNULL(lesson, 0),
        spelling
      );
    `)
  }

  private tableExists(name: string): boolean {
    const row = this.db
      .prepare(
        `SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`,
      )
      .get(name) as { ok: number } | undefined
    return Boolean(row)
  }

  /** Resume or clean up interrupted words table rebuild. */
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

      // Unfinished temp alongside real data — discard temp and retry rebuild.
      this.db.exec(`DROP TABLE words_migrated`)
    } finally {
      this.db.pragma('foreign_keys = ON')
    }
  }

  private rebuildWordsWithoutLegacyUnique(): void {
    // wrong_words.word_id → words.id; must disable FK while dropping words.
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
          unit_title TEXT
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
          grade, term, unit, lesson, unit_title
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
          ${pick('unit_title')}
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

  listWordbooks(): Array<WordbookRow & { word_count: number }> {
    return this.db
      .prepare(
        `
        SELECT wb.id, wb.name, wb.created_at,
               COUNT(w.id) AS word_count
        FROM wordbooks wb
        LEFT JOIN words w ON w.wordbook_id = wb.id
        GROUP BY wb.id
        ORDER BY wb.id
        `,
      )
      .all() as Array<WordbookRow & { word_count: number }>
  }

  findWordbookByName(name: string): WordbookRow | undefined {
    return this.db
      .prepare(`SELECT id, name, created_at FROM wordbooks WHERE name = ?`)
      .get(name) as WordbookRow | undefined
  }

  createWordbook(name: string, createdAt: number): WordbookRow {
    const result = this.db
      .prepare(`INSERT INTO wordbooks (name, created_at) VALUES (?, ?)`)
      .run(name, createdAt)
    return {
      id: Number(result.lastInsertRowid),
      name,
      created_at: createdAt,
    }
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
  }): void {
    this.db
      .prepare(
        `
        INSERT OR IGNORE INTO words (
          wordbook_id, spelling, phonetic, meaning,
          grade, term, unit, lesson, unit_title
        )
        VALUES (
          @wordbookId, @spelling, @phonetic, @meaning,
          @grade, @term, @unit, @lesson, @unitTitle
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
      })
  }

  listWordsByBook(
    wordbookId: number,
    filter: WordListFilter = {},
  ): WordRow[] {
    const clauses = ['wordbook_id = @wordbookId']
    const params: Record<string, number> = { wordbookId }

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

    return this.db
      .prepare(
        `
        SELECT id, wordbook_id, spelling, phonetic, meaning,
               grade, term, unit, lesson, unit_title
        FROM words
        WHERE ${clauses.join(' AND ')}
        ORDER BY
          IFNULL(grade, 0),
          IFNULL(term, 0),
          IFNULL(unit, 0),
          IFNULL(lesson, 0),
          id
        `,
      )
      .all(params) as WordRow[]
  }

  listWrongReviewWords(): WordRow[] {
    return this.db
      .prepare(
        `
        SELECT w.id, w.wordbook_id, w.spelling, w.phonetic, w.meaning,
               w.grade, w.term, w.unit, w.lesson, w.unit_title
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

  listWrongWords(): WrongWordRow[] {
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
}

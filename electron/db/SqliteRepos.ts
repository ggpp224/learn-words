import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

export interface WordRow {
  id: number
  wordbook_id: number
  spelling: string
  phonetic: string | null
  meaning: string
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
  UNIQUE(wordbook_id, spelling)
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
    this.db.exec(SCHEMA)
    this.migrate()
  }

  private migrate(): void {
    const columns = this.db
      .prepare(`PRAGMA table_info(wrong_words)`)
      .all() as Array<{ name: string }>
    const names = new Set(columns.map((c) => c.name))
    if (!names.has('last_wrong_input')) {
      this.db.exec(
        `ALTER TABLE wrong_words ADD COLUMN last_wrong_input TEXT`,
      )
    }
  }

  close(): void {
    this.db.close()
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
  }): void {
    this.db
      .prepare(
        `
        INSERT OR IGNORE INTO words (wordbook_id, spelling, phonetic, meaning)
        VALUES (@wordbookId, @spelling, @phonetic, @meaning)
        `,
      )
      .run(input)
  }

  listWordsByBook(wordbookId: number): WordRow[] {
    return this.db
      .prepare(
        `
        SELECT id, wordbook_id, spelling, phonetic, meaning
        FROM words
        WHERE wordbook_id = ?
        ORDER BY id
        `,
      )
      .all(wordbookId) as WordRow[]
  }

  listWrongReviewWords(): WordRow[] {
    return this.db
      .prepare(
        `
        SELECT w.id, w.wordbook_id, w.spelling, w.phonetic, w.meaning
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

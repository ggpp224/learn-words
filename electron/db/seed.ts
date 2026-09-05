import { SEED_WORDBOOK_NAME, SEED_WORDS } from './seedWords'
import {
  BNU_EXPECTED_MIN_COUNT,
  BNU_PRIMARY_WORDS,
  BNU_WORDBOOK_NAME,
} from './bnu'
import {
  CHINESE_EXPECTED_MIN_COUNT,
  CHINESE_PRIMARY_WORDS,
  CHINESE_WORDBOOK_NAME,
} from './chinese'
import type { SqliteRepos } from './SqliteRepos'

export function ensureSeedData(repo: SqliteRepos): {
  seeded: boolean
  wordbookId: number
} {
  let seeded = false
  const cetId = ensureCetWordbook(repo)
  if (cetId.created) {
    seeded = true
  }

  const bnuId = ensureBnuWordbook(repo)
  if (bnuId.created || bnuId.backfilled) {
    seeded = true
  }

  const chineseId = ensureChineseWordbook(repo)
  if (chineseId.created || chineseId.backfilled) {
    seeded = true
  }

  return { seeded, wordbookId: bnuId.id || cetId.id || chineseId.id }
}

function ensureCetWordbook(repo: SqliteRepos): {
  id: number
  created: boolean
} {
  const existing = repo.findWordbookByName(SEED_WORDBOOK_NAME)
  if (existing) {
    return { id: existing.id, created: false }
  }
  const book = repo.createWordbook(SEED_WORDBOOK_NAME, Date.now(), 'en')
  for (const word of SEED_WORDS) {
    repo.insertWord({
      wordbookId: book.id,
      spelling: word.spelling,
      phonetic: word.phonetic,
      meaning: word.meaning,
    })
  }
  return { id: book.id, created: true }
}

function ensureBnuWordbook(repo: SqliteRepos): {
  id: number
  created: boolean
  backfilled: boolean
} {
  const existing = repo.findWordbookByName(BNU_WORDBOOK_NAME)
  if (!existing) {
    const book = repo.createWordbook(BNU_WORDBOOK_NAME, Date.now(), 'en')
    insertBnuWords(repo, book.id)
    return { id: book.id, created: true, backfilled: false }
  }

  const count = repo.countWordsByBook(existing.id)
  if (count < BNU_EXPECTED_MIN_COUNT) {
    insertBnuWords(repo, existing.id)
    return { id: existing.id, created: false, backfilled: true }
  }

  return { id: existing.id, created: false, backfilled: false }
}

function insertBnuWords(repo: SqliteRepos, wordbookId: number): void {
  for (const word of BNU_PRIMARY_WORDS) {
    repo.insertWord({
      wordbookId,
      spelling: word.spelling,
      phonetic: word.phonetic,
      meaning: word.meaning,
      grade: word.grade,
      term: word.term,
      unit: word.unit,
      lesson: word.lesson,
      unitTitle: word.unitTitle,
    })
  }
}

function ensureChineseWordbook(repo: SqliteRepos): {
  id: number
  created: boolean
  backfilled: boolean
} {
  const existing = repo.findWordbookByName(CHINESE_WORDBOOK_NAME)
  if (!existing) {
    const book = repo.createWordbook(CHINESE_WORDBOOK_NAME, Date.now(), 'zh')
    insertChineseWords(repo, book.id)
    return { id: book.id, created: true, backfilled: false }
  }

  const before = repo.countWordsByBook(existing.id)
  insertChineseWords(repo, existing.id)
  repairChineseSeedContent(repo, existing.id)
  const after = repo.countWordsByBook(existing.id)
  return {
    id: existing.id,
    created: false,
    backfilled: after > before || before < CHINESE_EXPECTED_MIN_COUNT,
  }
}

function insertChineseWords(repo: SqliteRepos, wordbookId: number): void {
  for (const word of CHINESE_PRIMARY_WORDS) {
    repo.insertWord({
      wordbookId,
      spelling: word.spelling,
      phonetic: word.phonetic,
      meaning: word.meaning,
      grade: word.grade,
      term: word.term,
      unit: word.unit,
      lesson: word.lesson,
      unitTitle: word.unitTitle,
      entryKind: word.entryKind,
    })
  }
}

/** Fix misleading glosses / incomplete pinyin already written to local DB. */
function repairChineseSeedContent(
  repo: SqliteRepos,
  wordbookId: number,
): void {
  repo.updateWordContent({
    wordbookId,
    spelling: '倦',
    entryKind: 'char',
    grade: 3,
    term: 1,
    unit: 2,
    lesson: 1,
    meaning: '疲乏',
    phonetic: 'juàn',
  })
  repo.updateWordContent({
    wordbookId,
    spelling: '疲倦',
    entryKind: 'word',
    grade: 3,
    term: 1,
    unit: 2,
    lesson: 1,
    meaning: '疲乏；劳累',
    phonetic: 'pí juàn',
  })
}

import { SEED_WORDBOOK_NAME, SEED_WORDS } from './seedWords'
import {
  BNU_EXPECTED_MIN_COUNT,
  BNU_PRIMARY_WORDS,
  BNU_WORDBOOK_NAME,
} from './bnu'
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

  return { seeded, wordbookId: bnuId.id || cetId.id }
}

function ensureCetWordbook(repo: SqliteRepos): {
  id: number
  created: boolean
} {
  const existing = repo.findWordbookByName(SEED_WORDBOOK_NAME)
  if (existing) {
    return { id: existing.id, created: false }
  }
  const book = repo.createWordbook(SEED_WORDBOOK_NAME, Date.now())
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
    const book = repo.createWordbook(BNU_WORDBOOK_NAME, Date.now())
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

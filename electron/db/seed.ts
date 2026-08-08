import { SEED_WORDBOOK_NAME, SEED_WORDS } from './seedWords'
import type { SqliteRepos } from './SqliteRepos'

export function ensureSeedData(repo: SqliteRepos): {
  seeded: boolean
  wordbookId: number
} {
  const existing = repo.findWordbookByName(SEED_WORDBOOK_NAME)
  if (existing) {
    return { seeded: false, wordbookId: existing.id }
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
  return { seeded: true, wordbookId: book.id }
}

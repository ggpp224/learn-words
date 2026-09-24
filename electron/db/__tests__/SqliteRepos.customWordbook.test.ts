import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

let SqliteReposCtor: typeof import('../SqliteRepos').SqliteRepos | null =
  null
let loadError: unknown = null

try {
  const mod = await import('../SqliteRepos')
  const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-words-probe-'))
  const probe = new mod.SqliteRepos(path.join(probeDir, 'probe.sqlite'))
  probe.close()
  fs.rmSync(probeDir, { recursive: true, force: true })
  SqliteReposCtor = mod.SqliteRepos
} catch (error) {
  loadError = error
  SqliteReposCtor = null
}

describe.runIf(SqliteReposCtor != null)('SqliteRepos.customWordbook', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true })
      } catch {
        // ignore
      }
    }
  })

  function openRepo() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-words-db-'))
    tempDirs.push(dir)
    return new SqliteReposCtor!(path.join(dir, 'test.sqlite'))
  }

  it('creates custom zh wordbook with origin=custom', () => {
    const repo = openRepo()
    const book = repo.createWordbook('我的生字', Date.now(), 'zh', 'custom')
    expect(book.origin).toBe('custom')
    const listed = repo.listWordbooks('zh')
    expect(listed.some((b) => b.id === book.id && b.origin === 'custom')).toBe(
      true,
    )
    repo.close()
  })

  it('imports words into custom book and skips duplicates', () => {
    const repo = openRepo()
    const book = repo.createWordbook('导入库', Date.now(), 'zh', 'custom')
    const first = repo.importWords(book.id, [
      { spelling: '春', entryKind: 'char' },
      { spelling: '春天', entryKind: 'word' },
    ])
    expect(first.imported).toBe(2)
    const second = repo.importWords(book.id, [
      { spelling: '春', entryKind: 'char' },
      { spelling: '夏', entryKind: 'char' },
    ])
    expect(second.imported).toBe(1)
    expect(second.skipped).toBe(1)
    expect(repo.countWordsByBook(book.id)).toBe(3)
    repo.close()
  })

  it('rejects import into seed wordbook', () => {
    const repo = openRepo()
    const seed = repo.createWordbook('内置', Date.now(), 'zh', 'seed')
    expect(() =>
      repo.importWords(seed.id, [{ spelling: '天', entryKind: 'char' }]),
    ).toThrow(/自定义/)
    repo.close()
  })

  it('deletes custom wordbook with cascade and blocks seed delete', () => {
    const repo = openRepo()
    const seed = repo.createWordbook('统编', Date.now(), 'zh', 'seed')
    const custom = repo.createWordbook('临时库', Date.now(), 'zh', 'custom')
    repo.importWords(custom.id, [{ spelling: '字', entryKind: 'char' }])
    const words = repo.listWordsByBook(custom.id)
    expect(words).toHaveLength(1)
    repo.recordWrongWord(words[0]!.id, Date.now(), '误')

    expect(() => repo.deleteWordbook(seed.id)).toThrow(/内置/)
    repo.deleteWordbook(custom.id)
    expect(repo.findWordbookById(custom.id)).toBeUndefined()
    expect(repo.listWrongWords('zh')).toHaveLength(0)
    repo.close()
  })
})

describe.runIf(SqliteReposCtor == null)(
  'SqliteRepos.customWordbook (skipped)',
  () => {
    it('notes ABI mismatch between Electron and current Node', () => {
      expect(String(loadError)).toMatch(/NODE_MODULE_VERSION|better-sqlite3/)
    })
  },
)

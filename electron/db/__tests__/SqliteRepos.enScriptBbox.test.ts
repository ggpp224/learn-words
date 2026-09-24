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

describe.runIf(SqliteReposCtor != null)('SqliteRepos.enScriptBbox', () => {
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

  it('persists page_seq and bbox_json on import', () => {
    const repo = openRepo()
    const result = repo.importEnScript({
      title: 'Lesson 1',
      grade: 3,
      term: 1,
      unit: 1,
      lesson: 1,
      lines: [
        {
          role: 'Julie',
          text: 'Hello!',
          pageSeq: 0,
          bbox: { x: 0.1, y: 0.2, w: 0.4, h: 0.08 },
        },
        {
          role: 'Max',
          text: 'Hi!',
          pageSeq: 1,
          bbox: null,
        },
      ],
      pagePaths: ['/tmp/a.jpg', '/tmp/b.jpg'],
    })
    expect(result.lineCount).toBe(2)
    expect(result.pageCount).toBe(2)

    const lines = repo.listEnLinesByScript(result.scriptId)
    expect(lines[0]?.page_seq).toBe(0)
    expect(lines[0]?.bbox_json).toBe(
      JSON.stringify({ x: 0.1, y: 0.2, w: 0.4, h: 0.08 }),
    )
    expect(lines[1]?.page_seq).toBe(1)
    expect(lines[1]?.bbox_json).toBeNull()
    repo.close()
  })
})

describe.runIf(SqliteReposCtor == null)(
  'SqliteRepos.enScriptBbox (skipped)',
  () => {
    it('notes ABI mismatch between Electron and current Node', () => {
      expect(String(loadError)).toMatch(/NODE_MODULE_VERSION|better-sqlite3/)
    })
  },
)

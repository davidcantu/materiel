import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'
import { openEncryptedConnection, openTestDatabase } from '../../db/connection'
import { resolveDatabaseKey } from '../../db/key'
import { validateRestoreCandidate } from '../validate-restore'

const KEY = 'test-key-materiel-0001'
const dirs: string[] = []

afterEach(() => {
  while (dirs.length) {
    const dir = dirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function tempPath(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'materiel-restore-'))
  dirs.push(dir)
  return join(dir, name)
}

function keyBuffer(key: string): Buffer {
  return resolveDatabaseKey({
    dbPath: tempPath('k.db'),
    key,
    allowEnvKey: false,
    safeStorage: null
  }).key
}

function makeMaterielDb(key = KEY): string {
  const path = tempPath('backup.db')
  openTestDatabase(path, key).close()
  return path
}

test('accepts a Materiel backup encrypted with the same key', () => {
  const path = makeMaterielDb()
  const info = validateRestoreCandidate(path, keyBuffer(KEY))
  assert.ok(info.migrationVersion >= 1)
})

test('rejects a backup encrypted with a different key', () => {
  const path = makeMaterielDb('another-install-key-0002')
  assert.throws(
    () => validateRestoreCandidate(path, keyBuffer(KEY)),
    /cannot be opened with this computer/
  )
})

test('rejects a file that is not a database', () => {
  const path = tempPath('notes.db')
  writeFileSync(path, 'just some text, not SQLite')
  assert.throws(
    () => validateRestoreCandidate(path, keyBuffer(KEY)),
    /cannot be opened with this computer/
  )
})

test('rejects an encrypted database without Materiel migrations', () => {
  const path = tempPath('other.db')
  const db = openEncryptedConnection(path, keyBuffer(KEY))
  db.exec('CREATE TABLE something_else (id INTEGER)')
  db.close()
  assert.throws(() => validateRestoreCandidate(path, keyBuffer(KEY)), /not a Materiel database/)
})

test('rejects a backup from a newer schema', () => {
  const path = makeMaterielDb()
  const db = openEncryptedConnection(path, keyBuffer(KEY))
  db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
    9999,
    'future',
    new Date().toISOString()
  )
  db.close()
  assert.throws(() => validateRestoreCandidate(path, keyBuffer(KEY)), /newer version of Materiel/)
})

test('rejects a missing file', () => {
  assert.throws(() => validateRestoreCandidate(tempPath('missing.db'), keyBuffer(KEY)), /not found/)
})

test('never modifies the candidate file', () => {
  const path = makeMaterielDb()
  const before = readFileSync(path)
  validateRestoreCandidate(path, keyBuffer(KEY))
  assert.ok(readFileSync(path).equals(before))
})

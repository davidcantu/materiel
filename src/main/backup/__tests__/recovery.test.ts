import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'
import { openTestDatabase } from '../../db/connection'
import { persistDatabaseKey, resolveDatabaseKey } from '../../db/key'
import {
  createRecoveryFile,
  IncorrectRecoveryPassphraseError,
  parseRecoveryFile,
  readLocalRecoveryFile,
  recoveryMatchesKey,
  recoverySidecarName,
  removeLocalRecoveryFile,
  serializeRecoveryFile,
  unwrapRecoveryKey,
  writeLocalRecoveryFile,
  type RecoveryFileV1
} from '../recovery'
import { RestoreKeyMismatchError, validateRestoreCandidate } from '../validate-restore'

// Cheap KDF so tests run fast; production default is N=2^17.
const FAST_KDF: RecoveryFileV1['kdf'] = { name: 'scrypt', N: 1024, r: 8, p: 1 }
const PASS = 'correct horse battery staple'
const dirs: string[] = []

afterEach(() => {
  while (dirs.length) {
    const dir = dirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'materiel-recovery-'))
  dirs.push(dir)
  return dir
}

test('wraps and unwraps the database key with the passphrase', async () => {
  const key = randomBytes(32)
  const file = await createRecoveryFile(key, PASS, PASS, { kdf: FAST_KDF })
  assert.ok(!JSON.stringify(file).includes(key.toString('hex')), 'raw key must not appear')
  const back = await unwrapRecoveryKey(parseRecoveryFile(serializeRecoveryFile(file)), PASS)
  assert.ok(back.equals(key))
  assert.ok(recoveryMatchesKey(file, key))
  assert.ok(!recoveryMatchesKey(file, randomBytes(32)))
})

test('uses a strong scrypt setting by default', async () => {
  const file = await createRecoveryFile(randomBytes(32), PASS, PASS)
  assert.equal(file.kdf.N, 2 ** 17)
})

test('rejects a wrong passphrase', async () => {
  const file = await createRecoveryFile(randomBytes(32), PASS, PASS, { kdf: FAST_KDF })
  await assert.rejects(
    unwrapRecoveryKey(file, 'not the passphrase at all'),
    IncorrectRecoveryPassphraseError
  )
  await assert.rejects(unwrapRecoveryKey(file, ''), IncorrectRecoveryPassphraseError)
})

test('enforces passphrase length and confirmation', async () => {
  await assert.rejects(createRecoveryFile(randomBytes(32), 'short', 'short'), /at least 12/)
  await assert.rejects(createRecoveryFile(randomBytes(32), PASS, `${PASS}!`), /does not match/)
})

test('rejects files that are not recovery files or ask for excessive work', async () => {
  assert.throws(() => parseRecoveryFile('nope'), /not a Materiel recovery file/)
  assert.throws(() => parseRecoveryFile('{"format":"other"}'), /not a Materiel recovery file/)
  const file = await createRecoveryFile(randomBytes(32), PASS, PASS, { kdf: FAST_KDF })
  const greedy = { ...file, kdf: { ...file.kdf, N: 2 ** 22 } }
  assert.throws(() => parseRecoveryFile(JSON.stringify(greedy)), /not a Materiel recovery file/)
})

test('names the sidecar after the backup file', () => {
  assert.equal(
    recoverySidecarName('materiel-backup-2026-12-08-14-50.db'),
    'materiel-backup-2026-12-08-14-50.recovery.json'
  )
})

test('stores the local recovery file privately and removes it', async () => {
  const path = join(tempDir(), 'backup-recovery.json')
  const file = await createRecoveryFile(randomBytes(32), PASS, PASS, { kdf: FAST_KDF })
  writeLocalRecoveryFile(path, file)
  assert.deepEqual(readLocalRecoveryFile(path), file)
  assert.equal(statSync(path).mode & 0o777, 0o600)
  removeLocalRecoveryFile(path)
  assert.equal(readLocalRecoveryFile(path), null)
})

test('end to end: a backup from another install opens after recovery', async () => {
  // Install A makes a backup and a recovery file.
  const keyA = randomBytes(32)
  const backupPath = join(tempDir(), 'materiel-backup.db')
  openTestDatabase(backupPath, keyA).close()
  const recovery = await createRecoveryFile(keyA, PASS, PASS, { kdf: FAST_KDF })

  // Install B has its own key and cannot open the backup.
  const keyB = randomBytes(32)
  assert.throws(() => validateRestoreCandidate(backupPath, keyB), RestoreKeyMismatchError)

  // With the passphrase, B recovers A's key, opens the backup and stores the key.
  const recovered = await unwrapRecoveryKey(recovery, PASS)
  assert.ok(validateRestoreCandidate(backupPath, recovered).migrationVersion >= 1)

  // Without OS secure storage (as in tests), keys use the dev-only plaintext file.
  const previous = process.env.MAIN_VITE_ALLOW_DEV_DB_KEY
  process.env.MAIN_VITE_ALLOW_DEV_DB_KEY = 'true'
  try {
    const dbPath = join(tempDir(), 'materiel.db')
    persistDatabaseKey({ dbPath, key: recovered, safeStorage: null })
    const resolved = resolveDatabaseKey({ dbPath, safeStorage: null, allowEnvKey: false })
    assert.ok(resolved.key.equals(keyA))
    assert.ok(existsSync(`${dbPath}.key.dev`))
    assert.equal(readFileSync(`${dbPath}.key.dev`, 'utf8'), keyA.toString('hex'))
  } finally {
    if (previous === undefined) delete process.env.MAIN_VITE_ALLOW_DEV_DB_KEY
    else process.env.MAIN_VITE_ALLOW_DEV_DB_KEY = previous
  }
})

test('refuses to store a plaintext key in production', () => {
  const previous = process.env.MAIN_VITE_APP_ENV
  process.env.MAIN_VITE_APP_ENV = 'production'
  try {
    assert.throws(
      () =>
        persistDatabaseKey({
          dbPath: join(tempDir(), 'materiel.db'),
          key: randomBytes(32),
          safeStorage: null
        }),
      /secure storage is unavailable/
    )
  } finally {
    if (previous === undefined) delete process.env.MAIN_VITE_APP_ENV
    else process.env.MAIN_VITE_APP_ENV = previous
  }
})

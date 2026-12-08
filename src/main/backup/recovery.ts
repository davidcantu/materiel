/**
 * Backup recovery passphrase.
 *
 * The SQLCipher key normally lives only in this computer's keychain, so a backup can
 * only be opened by the install that made it. When the user sets a recovery passphrase,
 * the key is wrapped with it (scrypt → AES-256-GCM) into a small recovery file that is
 * uploaded next to each backup. On another computer, the backup plus its recovery file
 * plus the passphrase give back the key. The cloud provider never sees the key itself.
 *
 * No Electron imports, so it can be unit-tested directly.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt } from 'crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { dirname } from 'path'
import { RECOVERY_MIN_LENGTH } from '../../shared/backup'

export const RECOVERY_FORMAT = 'materiel-recovery'
export const RECOVERY_SIDECAR_SUFFIX = '.recovery.json'

/** Stronger than the local unlock passphrase: recovery files sit in the cloud. */
const DEFAULT_KDF = { name: 'scrypt' as const, N: 2 ** 17, r: 8, p: 1 }
/**
 * Upper bounds when reading a file, so a crafted file cannot demand huge memory/CPU.
 * scrypt needs about 128 × N × r bytes: at most 256 MB here.
 */
const MAX_N = 2 ** 18
const MAX_R = 8
const MAX_P = 4
const KEY_LEN = 32

export type RecoveryFileV1 = {
  format: typeof RECOVERY_FORMAT
  version: 1
  kdf: { name: 'scrypt'; N: number; r: number; p: number }
  /** Hex. */
  salt: string
  /** Hex of iv(12) || tag(16) || ciphertext. */
  wrappedKey: string
  /** First 16 hex chars of SHA-256(db key): spots a stale file without the passphrase. */
  keyFingerprint: string
  createdAt: string
}

export class IncorrectRecoveryPassphraseError extends Error {
  constructor() {
    super('Incorrect recovery passphrase.')
    this.name = 'IncorrectRecoveryPassphraseError'
  }
}

export function recoveryKeyFingerprint(dbKey: Buffer): string {
  return createHash('sha256').update(dbKey).digest('hex').slice(0, 16)
}

/** `materiel-backup-X.db` → `materiel-backup-X.recovery.json` */
export function recoverySidecarName(backupFileName: string): string {
  return backupFileName.replace(/\.db$/i, '') + RECOVERY_SIDECAR_SUFFIX
}

export function assertRecoveryPassphrase(passphrase: string, confirm: string): void {
  if (typeof passphrase !== 'string' || passphrase.length < RECOVERY_MIN_LENGTH) {
    throw new Error(`Recovery passphrase must be at least ${RECOVERY_MIN_LENGTH} characters.`)
  }
  if (passphrase !== confirm) {
    throw new Error('Recovery passphrase confirmation does not match.')
  }
}

function deriveKey(passphrase: string, salt: Buffer, kdf: RecoveryFileV1['kdf']): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      passphrase,
      salt,
      KEY_LEN,
      { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 256 * kdf.N * kdf.r + 1024 * 1024 },
      (error, derived) => (error ? reject(error) : resolve(derived))
    )
  })
}

export async function createRecoveryFile(
  dbKey: Buffer,
  passphrase: string,
  confirm: string,
  options: { now?: Date; kdf?: RecoveryFileV1['kdf'] } = {}
): Promise<RecoveryFileV1> {
  assertRecoveryPassphrase(passphrase, confirm)
  if (!Buffer.isBuffer(dbKey) || dbKey.length < 16) {
    throw new Error('Database key is unavailable in this session.')
  }
  const kdf = options.kdf ?? DEFAULT_KDF
  const salt = randomBytes(16)
  const material = await deriveKey(passphrase, salt, kdf)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', material, iv)
  const encrypted = Buffer.concat([cipher.update(dbKey), cipher.final()])
  return {
    format: RECOVERY_FORMAT,
    version: 1,
    kdf,
    salt: salt.toString('hex'),
    wrappedKey: Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('hex'),
    keyFingerprint: recoveryKeyFingerprint(dbKey),
    createdAt: (options.now ?? new Date()).toISOString()
  }
}

const HEX = /^[0-9a-f]+$/i

/** Parse and sanity-check a recovery file. Throws a user-facing Error when it is not one. */
export function parseRecoveryFile(text: string): RecoveryFileV1 {
  const fail = (): never => {
    throw new Error('This is not a Materiel recovery file.')
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return fail()
  }
  const f = raw as Partial<RecoveryFileV1> | null
  if (!f || f.format !== RECOVERY_FORMAT || f.version !== 1) return fail()
  const kdf = f.kdf
  if (
    !kdf ||
    kdf.name !== 'scrypt' ||
    !Number.isInteger(kdf.N) ||
    !Number.isInteger(kdf.r) ||
    !Number.isInteger(kdf.p) ||
    kdf.N < 2 ||
    kdf.N > MAX_N ||
    (kdf.N & (kdf.N - 1)) !== 0 ||
    kdf.r < 1 ||
    kdf.r > MAX_R ||
    kdf.p < 1 ||
    kdf.p > MAX_P
  ) {
    return fail()
  }
  if (typeof f.salt !== 'string' || !HEX.test(f.salt) || f.salt.length < 32) return fail()
  if (typeof f.wrappedKey !== 'string' || !HEX.test(f.wrappedKey)) return fail()
  if (f.wrappedKey.length < (12 + 16 + 16) * 2) return fail()
  if (typeof f.keyFingerprint !== 'string' || !HEX.test(f.keyFingerprint)) return fail()
  return {
    format: RECOVERY_FORMAT,
    version: 1,
    kdf: { name: 'scrypt', N: kdf.N, r: kdf.r, p: kdf.p },
    salt: f.salt,
    wrappedKey: f.wrappedKey,
    keyFingerprint: f.keyFingerprint,
    createdAt: typeof f.createdAt === 'string' ? f.createdAt : ''
  }
}

/** Unwrap the database key. Throws IncorrectRecoveryPassphraseError on a wrong passphrase. */
export async function unwrapRecoveryKey(file: RecoveryFileV1, passphrase: string): Promise<Buffer> {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new IncorrectRecoveryPassphraseError()
  }
  const material = await deriveKey(passphrase, Buffer.from(file.salt, 'hex'), file.kdf)
  const blob = Buffer.from(file.wrappedKey, 'hex')
  const decipher = createDecipheriv('aes-256-gcm', material, blob.subarray(0, 12))
  decipher.setAuthTag(blob.subarray(12, 28))
  let key: Buffer
  try {
    key = Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()])
  } catch {
    throw new IncorrectRecoveryPassphraseError()
  }
  if (recoveryKeyFingerprint(key) !== file.keyFingerprint) {
    throw new IncorrectRecoveryPassphraseError()
  }
  return key
}

export function recoveryMatchesKey(file: RecoveryFileV1, dbKey: Buffer): boolean {
  return file.keyFingerprint === recoveryKeyFingerprint(dbKey)
}

export function serializeRecoveryFile(file: RecoveryFileV1): string {
  return `${JSON.stringify(file, null, 2)}\n`
}

export function readLocalRecoveryFile(path: string): RecoveryFileV1 | null {
  if (!existsSync(path)) return null
  try {
    return parseRecoveryFile(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

export function writeLocalRecoveryFile(path: string, file: RecoveryFileV1): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, serializeRecoveryFile(file), { mode: 0o600 })
  renameSync(tmp, path)
}

export function removeLocalRecoveryFile(path: string): void {
  if (existsSync(path)) unlinkSync(path)
}

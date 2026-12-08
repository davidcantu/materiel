/**
 * Check a restore candidate before it replaces the live database.
 * No Electron imports, so it can be unit-tested directly.
 */
import { existsSync } from 'fs'
import Database from 'better-sqlite3-multiple-ciphers'
import { DB_CIPHER } from '../db/key'
import { getAppliedMigrationVersion, MIGRATIONS } from '../db/migrate'

export type RestoreCandidateInfo = {
  migrationVersion: number
}

/** The file did not open with the given key (another install's backup, or not SQLCipher). */
export class RestoreKeyMismatchError extends Error {
  constructor() {
    super(
      'This file cannot be opened with this computer’s Materiel key. ' +
        'It may come from another computer or another Materiel install, or it is not a Materiel backup.'
    )
    this.name = 'RestoreKeyMismatchError'
  }
}

/**
 * Open `candidatePath` read-only with `key` and confirm it is a Materiel database
 * this build can run. Throws a user-facing Error when it is not; never modifies the file.
 */
export function validateRestoreCandidate(candidatePath: string, key: Buffer): RestoreCandidateInfo {
  if (!existsSync(candidatePath)) {
    throw new Error('Restore file not found.')
  }

  let db: Database.Database
  try {
    db = new Database(candidatePath, { readonly: true, fileMustExist: true })
  } catch {
    throw new Error('Restore file could not be opened.')
  }

  try {
    try {
      db.pragma(`cipher='${DB_CIPHER}'`)
      db.key(key)
      db.prepare('SELECT count(*) FROM sqlite_master').get()
    } catch {
      throw new RestoreKeyMismatchError()
    }

    const migrationVersion = getAppliedMigrationVersion(db)
    if (migrationVersion < 1) {
      throw new Error('This file is not a Materiel database.')
    }
    const latest = MIGRATIONS[MIGRATIONS.length - 1]?.id ?? 0
    if (migrationVersion > latest) {
      throw new Error(
        'This backup was made by a newer version of Materiel. Update Materiel, then restore again.'
      )
    }
    return { migrationVersion }
  } finally {
    db.close()
  }
}

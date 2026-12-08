/**
 * Replace the live encrypted database from a local file or cloud download, then relaunch.
 *
 * A backup made by this install opens with this install's key and is restored directly.
 * A backup from another computer or install needs its recovery file and passphrase:
 * the restore is staged, the renderer asks for the passphrase, and
 * restoreWithRecoveryPassphrase() finishes it (or cancelPendingRecoveryRestore()).
 */

import { app, BrowserWindow, dialog, safeStorage } from 'electron'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync
} from 'fs'
import { basename, dirname, join } from 'path'
import type { BackupRestoreResult } from '../../shared/backup'
import { closeDatabase, getDatabase, getDatabasePath, initDatabase } from '../db'
import { getDefaultKeyFilePath, persistDatabaseKey } from '../db/key'
import { isUnlockRequired } from '../db/unlock'
import { getBackupProvider, resolveProviderId } from './providers'
import {
  parseRecoveryFile,
  recoverySidecarName,
  unwrapRecoveryKey,
  writeLocalRecoveryFile,
  type RecoveryFileV1
} from './recovery'
import { localRecoveryPath } from './recovery-local'
import { getActiveBackupProvider } from './scheduler'
import { RestoreKeyMismatchError, validateRestoreCandidate } from './validate-restore'

type RestoreSource = 'file' | 'cloud'

type PendingRecovery = {
  stagedPath: string
  recovery: RecoveryFileV1
  source: RestoreSource
}

/** A restore waiting for its recovery passphrase (at most one at a time). */
let pending: PendingRecovery | null = null

const NEEDS_PASSPHRASE_MESSAGE =
  'This backup was made on another computer or Materiel install. Enter its recovery passphrase to restore it.'

function backupDir(): string {
  const dir = join(app.getPath('userData'), 'restore-safety')
  mkdirSync(dir, { recursive: true })
  return dir
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function stagedPathFor(livePath: string): string {
  return `${livePath}.restore-tmp`
}

function checkpointIfOpen(): void {
  const handle = getDatabase()
  if (!handle?.db) return
  try {
    handle.db.pragma('wal_checkpoint(TRUNCATE)')
  } catch (error) {
    console.warn('[restore] wal_checkpoint failed', error)
  }
}

function clearPending(): void {
  if (pending) {
    rmSync(pending.stagedPath, { force: true })
    pending = null
  }
}

/**
 * Replace the live database with an already-validated staged file.
 * With `newKey`, also replace this install's stored key (backup from another install).
 */
function commitStaged(stagedPath: string, newKey?: Buffer): void {
  const livePath = getDatabasePath()
  checkpointIfOpen()
  closeDatabase()

  const safetyStamp = stamp()
  const safety = join(backupDir(), `materiel-before-restore-${safetyStamp}.db`)
  if (existsSync(livePath)) {
    copyFileSync(livePath, safety)
  }

  const keyPath = getDefaultKeyFilePath(livePath)
  const keyFiles = [keyPath, `${keyPath}.dev`].filter((path) => existsSync(path))
  if (newKey) {
    // Keep the old key next to the old database so the safety copy stays openable.
    for (const path of keyFiles) {
      copyFileSync(path, join(backupDir(), `${basename(safety)}${path.slice(livePath.length)}`))
    }
    persistDatabaseKey({
      dbPath: livePath,
      key: newKey,
      safeStorage: safeStorage.isEncryptionAvailable() ? safeStorage : null
    })
  }

  try {
    // Rename replaces the live file in one step (no window where it is missing).
    renameSync(stagedPath, livePath)
  } catch (error) {
    if (newKey) {
      // Put the old key back so the untouched live database still opens.
      for (const path of keyFiles) {
        copyFileSync(join(backupDir(), `${basename(safety)}${path.slice(livePath.length)}`), path)
      }
    }
    throw error
  }

  // Drop WAL/SHM leftovers so the restored main file is authoritative.
  for (const suffix of ['-wal', '-shm']) {
    const side = `${livePath}${suffix}`
    if (existsSync(side)) {
      try {
        unlinkSync(side)
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Copy `sourcePath` aside and validate it. Restores directly when it opens with this
 * install's key; otherwise stages it for a recovery passphrase when `findRecovery`
 * supplies a recovery file.
 */
async function startRestore(
  sourcePath: string,
  source: RestoreSource,
  findRecovery: () => Promise<RecoveryFileV1 | null>
): Promise<BackupRestoreResult> {
  clearPending()
  if (!existsSync(sourcePath)) {
    throw new Error('Restore source file not found')
  }
  const handle = getDatabase()
  if (!handle?.ready) {
    throw new Error('Materiel’s database is not open. Restart Materiel and try again.')
  }

  const livePath = getDatabasePath()
  const stagedPath = stagedPathFor(livePath)
  copyFileSync(sourcePath, stagedPath)
  try {
    validateRestoreCandidate(stagedPath, handle.keyMaterial)
  } catch (error) {
    if (!(error instanceof RestoreKeyMismatchError)) {
      rmSync(stagedPath, { force: true })
      throw error
    }
    let recovery: RecoveryFileV1 | null
    try {
      recovery = await findRecovery()
    } catch (findError) {
      rmSync(stagedPath, { force: true })
      throw findError
    }
    if (!recovery) {
      rmSync(stagedPath, { force: true })
      throw new Error(
        `${error.message} No recovery file was found for it, so it can only be restored on the install that made it.`,
        { cause: error }
      )
    }
    if (isUnlockRequired({ userDataPath: app.getPath('userData'), dbPath: livePath })) {
      rmSync(stagedPath, { force: true })
      throw new Error(
        'Turn off the app unlock passphrase (Settings → App unlock) before restoring a backup from another computer. You can turn it back on afterwards.',
        { cause: error }
      )
    }
    pending = { stagedPath, recovery, source }
    return { ok: false, needsRecoveryPassphrase: true, error: NEEDS_PASSPHRASE_MESSAGE }
  }

  commitStaged(stagedPath)
  relaunchSoon()
  return { ok: true, source, relaunching: true }
}

function relaunchSoon(): void {
  setTimeout(() => {
    if (!app.isPackaged) {
      // Under `npm run dev`, app.relaunch() would start Electron without the electron-vite
      // dev server (stale UI, stray process). Reopen the restored database in place and
      // reload the windows instead. Installed builds always do a full relaunch.
      try {
        initDatabase()
      } catch (error) {
        console.error('[restore] dev: could not reopen the restored database', error)
      }
      for (const window of BrowserWindow.getAllWindows()) window.reload()
      return
    }
    app.relaunch()
    app.exit(0)
  }, 250)
}

function readRecoveryFileAt(path: string): RecoveryFileV1 {
  return parseRecoveryFile(readFileSync(path, 'utf8'))
}

/** Look beside the chosen backup first; otherwise ask the user to pick the recovery file. */
async function findLocalRecovery(backupPath: string): Promise<RecoveryFileV1 | null> {
  const sidecar = join(dirname(backupPath), recoverySidecarName(basename(backupPath)))
  if (existsSync(sidecar)) {
    return readRecoveryFileAt(sidecar)
  }
  const pick = await dialog.showOpenDialog({
    title: 'Choose the recovery file for this backup',
    message:
      'This backup was made on another computer or Materiel install. Choose the .recovery.json file saved with it.',
    properties: ['openFile'],
    filters: [{ name: 'Materiel recovery file', extensions: ['json'] }]
  })
  if (pick.canceled || pick.filePaths.length === 0) {
    return null
  }
  return readRecoveryFileAt(pick.filePaths[0]!)
}

export async function restoreFromLocalFile(): Promise<BackupRestoreResult> {
  try {
    const pick = await dialog.showOpenDialog({
      title: 'Restore Materiel database',
      properties: ['openFile'],
      filters: [
        { name: 'Materiel backup / database', extensions: ['db', 'sqlite', 'materiel'] },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    if (pick.canceled || pick.filePaths.length === 0) {
      return { ok: false, error: 'Restore cancelled' }
    }
    const confirmed = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['Restore & relaunch', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Replace local database?',
      message:
        'This replaces your current Materiel database with the selected file. A safety copy is kept under restore-safety. The app will relaunch.'
    })
    if (confirmed.response !== 0) {
      return { ok: false, error: 'Restore cancelled' }
    }
    const backupPath = pick.filePaths[0]!
    return await startRestore(backupPath, 'file', () => findLocalRecovery(backupPath))
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Restore failed'
    }
  }
}

export async function restoreFromCloudLatest(): Promise<BackupRestoreResult> {
  try {
    const provider = getActiveBackupProvider() ?? getBackupProvider(resolveProviderId())
    if (!(await provider.isAuthenticated())) {
      return { ok: false, error: `${provider.label} is not connected` }
    }
    const confirmed = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['Restore & relaunch', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      title: 'Restore latest cloud backup?',
      message: `Download the latest backup from ${provider.label} and replace your local database. A safety copy is kept. The app will relaunch.`
    })
    if (confirmed.response !== 0) {
      return { ok: false, error: 'Restore cancelled' }
    }

    const dest = join(backupDir(), `cloud-download-${stamp()}.db`)
    const backupName = await provider.downloadLatestBackup(dest)
    return await startRestore(dest, 'cloud', async () => {
      const sidecarName = recoverySidecarName(backupName)
      const recoveryDest = join(backupDir(), `cloud-download-${stamp()}.recovery.json`)
      try {
        await provider.downloadLatestBackup(recoveryDest, (name) => name === sidecarName)
      } catch {
        return null
      }
      try {
        return readRecoveryFileAt(recoveryDest)
      } finally {
        rmSync(recoveryDest, { force: true })
      }
    })
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Cloud restore failed'
    }
  }
}

/** Finish a staged restore from another install. A wrong passphrase keeps it staged. */
export async function restoreWithRecoveryPassphrase(
  passphrase: string
): Promise<BackupRestoreResult> {
  const current = pending
  if (!current) {
    return { ok: false, error: 'No restore is waiting for a recovery passphrase.' }
  }
  let key: Buffer
  try {
    key = await unwrapRecoveryKey(current.recovery, passphrase)
  } catch (error) {
    return {
      ok: false,
      needsRecoveryPassphrase: true,
      error: error instanceof Error ? error.message : 'Incorrect recovery passphrase.'
    }
  }
  try {
    validateRestoreCandidate(current.stagedPath, key)
    pending = null
    commitStaged(current.stagedPath, key)
    // Keep the same recovery passphrase working for this install's future backups.
    try {
      writeLocalRecoveryFile(localRecoveryPath(), current.recovery)
    } catch (error) {
      console.warn('[restore] restored, but could not keep the recovery file', error)
    }
    relaunchSoon()
    return { ok: true, source: current.source, relaunching: true }
  } catch (error) {
    clearPending()
    rmSync(current.stagedPath, { force: true })
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Restore failed'
    }
  }
}

export function cancelPendingRecoveryRestore(): void {
  clearPending()
}

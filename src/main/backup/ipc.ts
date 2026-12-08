import { ipcMain } from 'electron'
import {
  getBackupSettings,
  listRecentBackupLogs,
  updateBackupSettings,
  type BackupSettingsPatch
} from '../db/backup'
import {
  RECOVERY_MIN_LENGTH,
  type BackupRestoreResult,
  type RecoverySetInput,
  type RecoveryStatusInfo
} from '../../shared/backup'
import { requireDatabase } from '../db'
import { getBackupProvider, resolveProviderId } from './providers'
import {
  createRecoveryFile,
  readLocalRecoveryFile,
  recoveryMatchesKey,
  removeLocalRecoveryFile,
  writeLocalRecoveryFile
} from './recovery'
import { localRecoveryPath } from './recovery-local'
import {
  cancelPendingRecoveryRestore,
  restoreFromCloudLatest,
  restoreFromLocalFile,
  restoreWithRecoveryPassphrase
} from './restore'
import {
  getActiveBackupProvider,
  setActiveBackupProvider,
  startBackupScheduler,
  triggerBackupNow
} from './scheduler'
import type { BackupStatus } from './types'

async function buildStatus(): Promise<BackupStatus> {
  const provider = getActiveBackupProvider() ?? getBackupProvider()
  const settings = getBackupSettings()
  return {
    providerId: provider.id,
    providerLabel: provider.label,
    configured: provider.isConfigured(),
    authenticated: await provider.isAuthenticated(),
    settings: {
      autoBackupEnabled: settings.autoBackupEnabled,
      backupIntervalHours: settings.backupIntervalHours,
      provider: settings.provider,
      lastBackupTime: settings.lastBackupTime,
      nextBackupTime: settings.nextBackupTime,
      updatedAt: settings.updatedAt
    }
  }
}

function recoveryStatus(): RecoveryStatusInfo {
  const file = readLocalRecoveryFile(localRecoveryPath())
  const key = requireDatabase().keyMaterial
  const enabled = Boolean(file && recoveryMatchesKey(file, key))
  return {
    enabled,
    updatedAt: enabled ? (file?.createdAt ?? null) : null,
    minLength: RECOVERY_MIN_LENGTH
  }
}

export function registerBackupIpc(): void {
  ipcMain.handle('backup:get-settings', () => getBackupSettings())

  ipcMain.handle('backup:set-settings', async (_event, patch: BackupSettingsPatch) => {
    const updated = updateBackupSettings(patch ?? {})

    if (patch?.provider) {
      const next = getBackupProvider(patch.provider)
      setActiveBackupProvider(next)
      startBackupScheduler(next)
    } else if (patch?.backupIntervalHours !== undefined || patch?.autoBackupEnabled !== undefined) {
      const active = getActiveBackupProvider()
      if (active) startBackupScheduler(active)
    }

    return updated
  })

  ipcMain.handle('backup:run-now', async () => triggerBackupNow())

  ipcMain.handle('backup:list-logs', (_event, limit?: number) =>
    listRecentBackupLogs(typeof limit === 'number' ? limit : 20)
  )

  ipcMain.handle('backup:get-status', async () => buildStatus())

  ipcMain.handle('backup:authenticate', async () => {
    const provider = getActiveBackupProvider() ?? getBackupProvider(resolveProviderId())
    await provider.authenticate()
    return buildStatus()
  })

  ipcMain.handle('backup:disconnect', async () => {
    const provider = getActiveBackupProvider() ?? getBackupProvider()
    await provider.disconnect()
    return buildStatus()
  })

  ipcMain.handle('backup:restore-from-file', async (): Promise<BackupRestoreResult> => {
    return restoreFromLocalFile()
  })

  ipcMain.handle('backup:restore-from-cloud', async (): Promise<BackupRestoreResult> => {
    return restoreFromCloudLatest()
  })

  ipcMain.handle(
    'backup:restore-with-recovery',
    async (_event, passphrase: string): Promise<BackupRestoreResult> =>
      restoreWithRecoveryPassphrase(typeof passphrase === 'string' ? passphrase : '')
  )
  ipcMain.handle('backup:cancel-recovery-restore', () => {
    cancelPendingRecoveryRestore()
  })

  ipcMain.handle('backup:get-recovery-status', (): RecoveryStatusInfo => recoveryStatus())
  ipcMain.handle(
    'backup:set-recovery',
    async (_event, input: RecoverySetInput): Promise<RecoveryStatusInfo> => {
      const file = await createRecoveryFile(
        requireDatabase().keyMaterial,
        input?.passphrase ?? '',
        input?.confirm ?? ''
      )
      writeLocalRecoveryFile(localRecoveryPath(), file)
      return recoveryStatus()
    }
  )
  ipcMain.handle('backup:remove-recovery', (): RecoveryStatusInfo => {
    removeLocalRecoveryFile(localRecoveryPath())
    return recoveryStatus()
  })
}

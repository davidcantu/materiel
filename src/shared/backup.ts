export type BackupProviderId = 'mock' | 'google-drive' | 'onedrive'

export type BackupSettingsInfo = {
  autoBackupEnabled: boolean
  backupIntervalHours: number
  provider: string | null
  lastBackupTime: string | null
  nextBackupTime: string | null
  updatedAt: string
}

export type BackupLogInfo = {
  id: string
  timestamp: string
  type: 'Full' | 'User'
  targetUserEmail: string | null
  status: 'Success' | 'Failed'
  fileName: string
  fileSize: string
  recordCount: Record<string, number>
  localPath: string | null
  errorMessage: string | null
  createdAt: string
}

export type BackupRunResultInfo = {
  ok: boolean
  trigger: 'hourly' | 'quit' | 'manual'
  providerId: BackupProviderId
  fileName: string
  fileSize: string
  logId: string
  errorMessage?: string
}

export type BackupStatusInfo = {
  providerId: BackupProviderId
  providerLabel: string
  configured: boolean
  authenticated: boolean
  settings: {
    autoBackupEnabled: boolean
    backupIntervalHours: number
    provider: string | null
    lastBackupTime: string | null
    nextBackupTime: string | null
    updatedAt: string
  }
}

export type BackupSettingsPatchInfo = {
  autoBackupEnabled?: boolean
  backupIntervalHours?: number
  provider?: BackupProviderId | null
  lastBackupTime?: string | null
  nextBackupTime?: string | null
}

export type BackupRestoreResult =
  | { ok: true; source: 'file' | 'cloud'; relaunching: true }
  | {
      ok: false
      error: string
      /**
       * The backup came from another computer or install. A restore is staged in the
       * main process; finish it with restoreBackupWithRecovery(passphrase) or cancel it.
       */
      needsRecoveryPassphrase?: true
    }

/** Minimum length for the backup recovery passphrase (stored, wrapped, in the cloud). */
export const RECOVERY_MIN_LENGTH = 12

export type RecoveryStatusInfo = {
  /** A recovery passphrase is set; new backups upload a recovery file. */
  enabled: boolean
  /** When the passphrase was set or last changed (ISO). */
  updatedAt: string | null
  minLength: number
}

export type RecoverySetInput = {
  passphrase: string
  confirm: string
}

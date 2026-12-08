import { contextBridge, ipcRenderer } from 'electron'
import type { AppInfo, DatabaseHealthInfo } from '../shared/app-info'
import type {
  BackupLogInfo,
  BackupRestoreResult,
  BackupRunResultInfo,
  BackupSettingsInfo,
  BackupSettingsPatchInfo,
  BackupStatusInfo,
  RecoverySetInput,
  RecoveryStatusInfo
} from '../shared/backup'
import type {
  PartInfo,
  PartInput,
  PartsListFilter,
  PartStatus,
  PartUpdateInput
} from '../shared/parts'
import type { ProfileInfo, ProfilePatch } from '../shared/profile'
import type {
  CompleteSystemInfo,
  CustomSystemInputInfo,
  FactorySystemInputInfo
} from '../shared/systems'
import type { AmmoInput, AmmoInventoryInfo, AmmoUpdateInput } from '../shared/ammo'
import type { LoadDevelopmentInfo, LoadInput, LoadUpdateInput } from '../shared/loads'
import type {
  NewShootingLogInputInfo,
  ShootingLogInfo,
  UpdateShootingLogInputInfo
} from '../shared/shooting-logs'
import type { DashboardSummary } from '../shared/dashboard'
import type { MilestonesSummary } from '../shared/milestones'
import type { UpdateCheckResult } from '../shared/updates'
import type { MaterielExportResult } from '../shared/export'
import type { MaterielImportResult } from '../shared/import'
import type {
  AiListModelsResult,
  AiProviderId,
  AiSaveKeyInput,
  AiSetModelInput,
  AiStatusInfo,
  AiTestConnectionResult
} from '../shared/ai'
import type {
  AiApplyInventorySuggestionInput,
  AiAssistantAskInput,
  AiAssistantAskResult
} from '../shared/ai-assistant'
import type { AiPrivacyPrefs } from '../shared/ai-privacy'
import type {
  UnlockAttemptInput,
  UnlockAttemptResult,
  UnlockChangeInput,
  UnlockDisableInput,
  UnlockEnableInput,
  UnlockStatusInfo
} from '../shared/unlock'
import type {
  AarListItem,
  AarPatch,
  AarRecord,
  AarStage,
  AarStageInput,
  AarAttachment,
  CreateAarInput,
  PpewsMismatchWarning,
  PpewsPatch,
  AarCompleteValidation,
  TrendsFilters,
  TrendsSummary
} from '../shared/aar'
import type {
  AiAnalysisListItem,
  AiCoachAnalyzeInput,
  AiCoachAnalyzeResult,
  AiExtractCofInput,
  AiExtractCofResult
} from '../shared/ai-coach'

const api = {
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('app:get-info'),
  getDatabaseHealth: (): Promise<DatabaseHealthInfo> => ipcRenderer.invoke('db:health'),
  getBackupSettings: (): Promise<BackupSettingsInfo> => ipcRenderer.invoke('backup:get-settings'),
  setBackupSettings: (patch: BackupSettingsPatchInfo): Promise<BackupSettingsInfo> =>
    ipcRenderer.invoke('backup:set-settings', patch),
  runBackupNow: (): Promise<BackupRunResultInfo> => ipcRenderer.invoke('backup:run-now'),
  listBackupLogs: (limit?: number): Promise<BackupLogInfo[]> =>
    ipcRenderer.invoke('backup:list-logs', limit),
  getBackupStatus: (): Promise<BackupStatusInfo> => ipcRenderer.invoke('backup:get-status'),
  authenticateBackup: (): Promise<BackupStatusInfo> => ipcRenderer.invoke('backup:authenticate'),
  disconnectBackup: (): Promise<BackupStatusInfo> => ipcRenderer.invoke('backup:disconnect'),
  restoreBackupFromFile: (): Promise<BackupRestoreResult> =>
    ipcRenderer.invoke('backup:restore-from-file'),
  restoreBackupFromCloud: (): Promise<BackupRestoreResult> =>
    ipcRenderer.invoke('backup:restore-from-cloud'),
  restoreBackupWithRecovery: (passphrase: string): Promise<BackupRestoreResult> =>
    ipcRenderer.invoke('backup:restore-with-recovery', passphrase),
  cancelRecoveryRestore: (): Promise<void> => ipcRenderer.invoke('backup:cancel-recovery-restore'),
  getRecoveryStatus: (): Promise<RecoveryStatusInfo> =>
    ipcRenderer.invoke('backup:get-recovery-status'),
  setRecoveryPassphrase: (input: RecoverySetInput): Promise<RecoveryStatusInfo> =>
    ipcRenderer.invoke('backup:set-recovery', input),
  removeRecoveryPassphrase: (): Promise<RecoveryStatusInfo> =>
    ipcRenderer.invoke('backup:remove-recovery'),
  getProfile: (): Promise<ProfileInfo> => ipcRenderer.invoke('profile:get'),
  updateProfile: (patch: ProfilePatch) => ipcRenderer.invoke('profile:update', patch),
  listParts: (filter?: PartsListFilter): Promise<PartInfo[]> =>
    ipcRenderer.invoke('parts:list', filter),
  getPart: (id: string): Promise<PartInfo | null> => ipcRenderer.invoke('parts:get', id),
  createPart: (input: PartInput): Promise<PartInfo> => ipcRenderer.invoke('parts:create', input),
  updatePart: (id: string, patch: PartUpdateInput): Promise<PartInfo> =>
    ipcRenderer.invoke('parts:update', id, patch),
  deletePart: (id: string): Promise<{ ok: true }> => ipcRenderer.invoke('parts:delete', id),
  setPartStatus: (
    id: string,
    status: PartStatus,
    options?: { soldToNote?: string | null }
  ): Promise<PartInfo> => ipcRenderer.invoke('parts:set-status', id, status, options),
  resetPartMaintenance: (id: string): Promise<PartInfo> =>
    ipcRenderer.invoke('parts:reset-maintenance', id),
  countSystems: (): Promise<number> => ipcRenderer.invoke('systems:count'),
  listSystems: (): Promise<CompleteSystemInfo[]> => ipcRenderer.invoke('systems:list'),
  getSystem: (id: string): Promise<CompleteSystemInfo | null> =>
    ipcRenderer.invoke('systems:get', id),
  createCustomSystem: (input: CustomSystemInputInfo): Promise<CompleteSystemInfo> =>
    ipcRenderer.invoke('systems:create-custom', input),
  createFactorySystem: (input: FactorySystemInputInfo): Promise<CompleteSystemInfo> =>
    ipcRenderer.invoke('systems:create-factory', input),
  promotePartToBuild: (partId: string, options?: { name?: string }): Promise<CompleteSystemInfo> =>
    ipcRenderer.invoke('systems:promote-part', partId, options),
  updateSystem: (
    id: string,
    patch: Partial<CustomSystemInputInfo & FactorySystemInputInfo> & {
      buildType?: 'custom' | 'factory'
    }
  ): Promise<CompleteSystemInfo> => ipcRenderer.invoke('systems:update', id, patch),
  deleteSystem: (id: string): Promise<{ ok: true; retainedLogCount: number }> =>
    ipcRenderer.invoke('systems:delete', id),
  listLogs: (): Promise<ShootingLogInfo[]> => ipcRenderer.invoke('logs:list'),
  getLog: (id: string): Promise<ShootingLogInfo | null> => ipcRenderer.invoke('logs:get', id),
  addLog: (input: NewShootingLogInputInfo): Promise<ShootingLogInfo> =>
    ipcRenderer.invoke('logs:add', input),
  updateLog: (input: UpdateShootingLogInputInfo): Promise<ShootingLogInfo> =>
    ipcRenderer.invoke('logs:update', input),
  deleteLog: (id: string): Promise<{ ok: true }> => ipcRenderer.invoke('logs:delete', id),
  listAmmo: (): Promise<AmmoInventoryInfo[]> => ipcRenderer.invoke('ammo:list'),
  getAmmo: (id: string): Promise<AmmoInventoryInfo | null> => ipcRenderer.invoke('ammo:get', id),
  createAmmo: (input: AmmoInput): Promise<AmmoInventoryInfo> =>
    ipcRenderer.invoke('ammo:create', input),
  updateAmmo: (id: string, patch: AmmoUpdateInput): Promise<AmmoInventoryInfo> =>
    ipcRenderer.invoke('ammo:update', id, patch),
  deleteAmmo: (id: string): Promise<{ ok: true }> => ipcRenderer.invoke('ammo:delete', id),
  moveAmmoToPractice: (id: string): Promise<AmmoInventoryInfo> =>
    ipcRenderer.invoke('ammo:move-to-practice', id),
  listLoads: (): Promise<LoadDevelopmentInfo[]> => ipcRenderer.invoke('loads:list'),
  getLoad: (id: string): Promise<LoadDevelopmentInfo | null> => ipcRenderer.invoke('loads:get', id),
  createLoad: (input: LoadInput): Promise<LoadDevelopmentInfo> =>
    ipcRenderer.invoke('loads:create', input),
  updateLoad: (id: string, patch: LoadUpdateInput): Promise<LoadDevelopmentInfo> =>
    ipcRenderer.invoke('loads:update', id, patch),
  deleteLoad: (id: string): Promise<{ ok: true }> => ipcRenderer.invoke('loads:delete', id),
  getDashboard: (): Promise<DashboardSummary> => ipcRenderer.invoke('dashboard:get'),
  getMilestones: (): Promise<MilestonesSummary> => ipcRenderer.invoke('milestones:get'),
  checkForUpdates: (): Promise<UpdateCheckResult> => ipcRenderer.invoke('updates:check'),
  importPickExcelFile: (): Promise<MaterielImportResult> =>
    ipcRenderer.invoke('import:pick-excel-file'),
  exportExcel: (): Promise<MaterielExportResult> => ipcRenderer.invoke('export:excel'),
  exportSampleExcel: (): Promise<MaterielExportResult> => ipcRenderer.invoke('export:sample-excel'),
  getAiStatus: (payload?: {
    provider?: AiProviderId
    rememberProvider?: boolean
  }): Promise<AiStatusInfo> => ipcRenderer.invoke('ai:getStatus', payload),
  saveAiKey: (input: AiSaveKeyInput): Promise<AiStatusInfo> =>
    ipcRenderer.invoke('ai:saveKey', input),
  removeAiKey: (payload?: { provider?: AiProviderId }): Promise<AiStatusInfo> =>
    ipcRenderer.invoke('ai:removeKey', payload),
  listAiModels: (payload?: { provider?: AiProviderId }): Promise<AiListModelsResult> =>
    ipcRenderer.invoke('ai:listModels', payload),
  testAiConnection: (payload?: { provider?: AiProviderId }): Promise<AiTestConnectionResult> =>
    ipcRenderer.invoke('ai:testConnection', payload),
  setAiModel: (input: AiSetModelInput): Promise<AiStatusInfo> =>
    ipcRenderer.invoke('ai:setModel', input),
  recheckAiConnection: (payload?: { provider?: AiProviderId }): Promise<AiTestConnectionResult> =>
    ipcRenderer.invoke('ai:recheck', payload),
  analyzeWithAiCoach: (input?: AiCoachAnalyzeInput): Promise<AiCoachAnalyzeResult> =>
    ipcRenderer.invoke('ai:analyze', input),
  extractCof: (input: AiExtractCofInput): Promise<AiExtractCofResult> =>
    ipcRenderer.invoke('ai:extractCof', input),
  listAiAnalyses: (limit?: number): Promise<AiAnalysisListItem[]> =>
    ipcRenderer.invoke('ai:listAnalyses', limit),
  askAiAssistant: (input: AiAssistantAskInput): Promise<AiAssistantAskResult> =>
    ipcRenderer.invoke('ai:ask', input),
  applyAiInventorySuggestion: (
    input: AiApplyInventorySuggestionInput
  ): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('ai:applyInventorySuggestion', input),
  getAiPrivacyPrefs: (): Promise<AiPrivacyPrefs> => ipcRenderer.invoke('ai:getPrivacyPrefs'),
  setAiPrivacyPrefs: (patch: Partial<AiPrivacyPrefs>): Promise<AiPrivacyPrefs> =>
    ipcRenderer.invoke('ai:setPrivacyPrefs', patch),

  getUnlockStatus: (): Promise<UnlockStatusInfo> => ipcRenderer.invoke('unlock:getStatus'),
  unlockAttempt: (input: UnlockAttemptInput): Promise<UnlockAttemptResult> =>
    ipcRenderer.invoke('unlock:attempt', input),
  enableUnlock: (input: UnlockEnableInput): Promise<UnlockStatusInfo> =>
    ipcRenderer.invoke('unlock:enable', input),
  changeUnlock: (input: UnlockChangeInput): Promise<UnlockStatusInfo> =>
    ipcRenderer.invoke('unlock:change', input),
  disableUnlock: (input: UnlockDisableInput): Promise<UnlockStatusInfo> =>
    ipcRenderer.invoke('unlock:disable', input),

  listAars: (): Promise<AarListItem[]> => ipcRenderer.invoke('aar:list'),
  getAar: (id: string): Promise<AarRecord | null> => ipcRenderer.invoke('aar:get', id),
  getAarByLog: (logEntryId: string): Promise<AarRecord | null> =>
    ipcRenderer.invoke('aar:getByLog', logEntryId),
  createAar: (input?: CreateAarInput): Promise<AarRecord> =>
    ipcRenderer.invoke('aar:create', input),
  updateAar: (id: string, patch: AarPatch): Promise<AarRecord> =>
    ipcRenderer.invoke('aar:update', id, patch),
  upsertAarPpews: (aarId: string, patches: PpewsPatch[]): Promise<AarRecord> =>
    ipcRenderer.invoke('aar:upsertPpews', aarId, patches),
  completeAar: (id: string): Promise<AarRecord> => ipcRenderer.invoke('aar:complete', id),
  reopenAar: (id: string): Promise<AarRecord> => ipcRenderer.invoke('aar:reopen', id),
  deleteAar: (id: string): Promise<{ ok: true }> => ipcRenderer.invoke('aar:delete', id),
  validateAar: (
    id: string
  ): Promise<{ validation: AarCompleteValidation; mismatch: PpewsMismatchWarning }> =>
    ipcRenderer.invoke('aar:validate', id),
  exportAarMarkdown: (id: string): Promise<{ markdown: string }> =>
    ipcRenderer.invoke('aar:exportMarkdown', id),
  getAarTrends: (filters?: TrendsFilters): Promise<TrendsSummary> =>
    ipcRenderer.invoke('aar:trends', filters),
  listAarStages: (aarId: string): Promise<AarStage[]> =>
    ipcRenderer.invoke('aar:listStages', aarId),
  replaceAarStages: (aarId: string, stages: AarStageInput[]): Promise<AarStage[]> =>
    ipcRenderer.invoke('aar:replaceStages', aarId, stages),
  confirmAarStages: (aarId: string, stages: AarStageInput[]): Promise<AarStage[]> =>
    ipcRenderer.invoke('aar:confirmStages', aarId, stages),
  pickAarAttachments: (
    aarId: string
  ): Promise<{ attachments: AarAttachment[]; skipped: string[] }> =>
    ipcRenderer.invoke('aar:pickAttachments', aarId),
  deleteAarAttachment: (id: string): Promise<{ ok: true }> =>
    ipcRenderer.invoke('aar:deleteAttachment', id)
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-expect-error (define in dts)
  window.api = api
}

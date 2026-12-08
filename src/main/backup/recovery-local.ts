/** Where this install keeps its wrapped recovery file (Electron userData). */
import { join } from 'path'
import { app } from 'electron'

export function localRecoveryPath(): string {
  return join(app.getPath('userData'), 'backup-recovery.json')
}

/** Helpers shared by the backup providers (no Electron imports). */

/** A database snapshot, not a sidecar (attachments `.tar`, recovery `.json`). */
export function isBackupDbName(name: string): boolean {
  return name.toLowerCase().endsWith('.db')
}

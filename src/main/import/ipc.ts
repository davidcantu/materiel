/**
 * Spreadsheet import / export / blank template IPC.
 * MaterielImportDocument remains an internal bridge (Excel → document → DB).
 */

import { dialog, ipcMain } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import type { MaterielExportResult } from '../../shared/export'
import type { MaterielImportDocument, MaterielImportResult } from '../../shared/import'
import { requireDatabase } from '../db/connection'
import { materielDocumentFromExcelBuffer } from '../db/excel-import'
import { buildMaterielSampleExcelBuffer } from '../db/excel-template'
import { buildMaterielExcelBuffer } from '../db/export-excel'
import { importMaterielDocument } from '../db/import-data'

function defaultExportFileName(): string {
  const stamp = new Date().toISOString().slice(0, 10)
  return `Materiel-export-${stamp}.xlsx`
}

function defaultTemplateFileName(): string {
  return 'Materiel-import-template.xlsx'
}

export function registerImportIpc(): void {
  /** Programmatic / test path — not exposed in the Settings UI. */
  ipcMain.handle(
    'import:from-json',
    (_event, document: MaterielImportDocument): MaterielImportResult => {
      return importMaterielDocument(requireDatabase().db, document)
    }
  )

  ipcMain.handle('import:pick-excel-file', async (): Promise<MaterielImportResult> => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Import Materiel spreadsheet',
        properties: ['openFile'],
        filters: [
          { name: 'Excel workbook', extensions: ['xlsx'] },
          { name: 'All files', extensions: ['*'] }
        ]
      })
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: false, error: 'Import cancelled' }
      }
      const path = result.filePaths[0]!
      const buffer = await readFile(path)
      const document = await materielDocumentFromExcelBuffer(buffer)
      return importMaterielDocument(requireDatabase().db, document)
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Spreadsheet import failed'
      }
    }
  })

  ipcMain.handle('export:excel', async (): Promise<MaterielExportResult> => {
    try {
      const save = await dialog.showSaveDialog({
        title: 'Export Materiel spreadsheet',
        defaultPath: defaultExportFileName(),
        filters: [{ name: 'Excel workbook', extensions: ['xlsx'] }]
      })
      if (save.canceled || !save.filePath) {
        return { ok: false, error: 'Export cancelled' }
      }
      const target = save.filePath.endsWith('.xlsx') ? save.filePath : `${save.filePath}.xlsx`
      const buffer = await buildMaterielExcelBuffer(requireDatabase().db)
      await writeFile(target, buffer)
      return { ok: true, path: target }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Export failed'
      }
    }
  })

  ipcMain.handle('export:sample-excel', async (): Promise<MaterielExportResult> => {
    try {
      const save = await dialog.showSaveDialog({
        title: 'Save Materiel blank spreadsheet template',
        defaultPath: defaultTemplateFileName(),
        filters: [{ name: 'Excel workbook', extensions: ['xlsx'] }]
      })
      if (save.canceled || !save.filePath) {
        return { ok: false, error: 'Export cancelled' }
      }
      const target = save.filePath.endsWith('.xlsx') ? save.filePath : `${save.filePath}.xlsx`
      const buffer = await buildMaterielSampleExcelBuffer()
      await writeFile(target, buffer)
      return { ok: true, path: target }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Template download failed'
      }
    }
  })
}

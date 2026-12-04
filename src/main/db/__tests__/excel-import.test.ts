import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import type Database from 'better-sqlite3-multiple-ciphers'
import ExcelJS from 'exceljs'
import { EXCEL_SHEET, INVENTORY_HEADERS } from '../../../shared/excel'
import { openTestDatabase } from '../connection'
import { materielDocumentFromExcelBuffer } from '../excel-import'
import { buildMaterielSampleExcelBuffer } from '../excel-template'
import { importMaterielDocument } from '../import-data'
import { listAmmoInventory } from '../ammo'
import { listParts } from '../parts'
import { listSystems } from '../systems'

const dirs: string[] = []

afterEach(() => {
  while (dirs.length) {
    const dir = dirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function setup(): Database.Database {
  const dir = mkdtempSync(join(tmpdir(), 'materiel-excel-import-'))
  dirs.push(dir)
  return openTestDatabase(join(dir, 'test.db'))
}

describe('blank template → import', () => {
  it('parses the blank template into a Materiel document', async () => {
    const buffer = await buildMaterielSampleExcelBuffer()
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer)
    assert.ok(workbook.getWorksheet(EXCEL_SHEET.readMe))
    assert.ok(workbook.getWorksheet(EXCEL_SHEET.inventory))
    assert.ok(workbook.getWorksheet(EXCEL_SHEET.builds))
    assert.ok(workbook.getWorksheet(EXCEL_SHEET.logs))
    assert.ok(workbook.getWorksheet(EXCEL_SHEET.ammo))

    const doc = await materielDocumentFromExcelBuffer(buffer)
    assert.equal(doc.version, 1)
    assert.equal(doc.parts.length, 1)
    assert.equal(doc.parts[0]?.type, 'Barrel')
    assert.equal(doc.builds?.length ?? 0, 0)
    assert.equal(doc.logs?.length ?? 0, 0)
    assert.equal(doc.ammo?.length ?? 0, 1)
    assert.ok(INVENTORY_HEADERS.includes('Muzzle type'))
  })

  it('imports blank template into an empty database', async () => {
    const db = setup()
    const buffer = await buildMaterielSampleExcelBuffer()
    const doc = await materielDocumentFromExcelBuffer(buffer)
    const result = importMaterielDocument(db, doc)
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.summary.partsCreated, 1)
    assert.equal(result.summary.buildsCreated, 0)
    assert.equal(result.summary.logsCreated, 0)
    assert.equal(result.summary.ammoCreated, 1)
    assert.equal(listSystems(db).length, 0)
    assert.equal(listAmmoInventory(db).length, 1)
    assert.ok(listParts(db).some((p) => p.id === 'bar-sample-1'))
  })

  it('round-trips Muzzle type on Inventory', async () => {
    const workbook = new ExcelJS.Workbook()
    const inventory = workbook.addWorksheet(EXCEL_SHEET.inventory)
    inventory.addRow([...INVENTORY_HEADERS])
    inventory.addRow([
      'sup-1',
      'Suppressor',
      'bolt_action',
      'Dead Air',
      'Sandman',
      null,
      null,
      'SN-SUP-1',
      'In Stock',
      'Suppressor',
      0,
      0,
      1000,
      null,
      null,
      null,
      null,
      null
    ])
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer())
    const doc = await materielDocumentFromExcelBuffer(buffer)
    assert.equal(doc.parts[0]?.muzzleType, 'Suppressor')
    const db = setup()
    const result = importMaterielDocument(db, doc)
    assert.equal(result.ok, true)
    const part = listParts(db).find((p) => p.id === 'sup-1')
    assert.equal(part?.muzzleType, 'Suppressor')
  })
})

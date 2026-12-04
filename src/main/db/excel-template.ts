/**
 * Blank Materiel Excel template for spreadsheet-first import.
 * Headers match export / excel-import parsers. One sample row on Inventory + Ammo;
 * Builds / Logs are headers-only so a download → import works without Advanced pairing.
 */

import ExcelJS from 'exceljs'
import {
  AMMO_HEADERS,
  BUILDS_HEADERS,
  EXCEL_SHEET,
  INVENTORY_HEADERS,
  LOGS_HEADERS
} from '../../shared/excel'

const BRAND_OD = '556B2F'
const BRAND_OD_DEEP = '4B5320'
const BRAND_SAND = 'C4B896'
const WHITE = 'FFFFFF'

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: `FF${WHITE}` }, name: 'Calibri', size: 11 }
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: `FF${BRAND_OD}` }
  }
  row.alignment = { vertical: 'middle', horizontal: 'left' }
  row.height = 22
}

function autosize(sheet: ExcelJS.Worksheet, min = 10, max = 42): void {
  sheet.columns.forEach((col) => {
    let width = min
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? '').length
      width = Math.min(max, Math.max(width, len + 2))
    })
    col.width = width
  })
}

function addReadMe(workbook: ExcelJS.Workbook): void {
  const sheet = workbook.addWorksheet(EXCEL_SHEET.readMe, {
    properties: { tabColor: { argb: `FF${BRAND_OD_DEEP}` } },
    views: [{ showGridLines: false }]
  })
  sheet.mergeCells('B2:G2')
  const title = sheet.getCell('B2')
  title.value = 'MATERIEL — blank Excel template'
  title.font = { name: 'Arial Black', size: 18, color: { argb: `FF${WHITE}` }, bold: true }
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${BRAND_OD_DEEP}` } }
  title.alignment = { vertical: 'middle', horizontal: 'left' }
  sheet.getRow(2).height = 36

  const lines = [
    'How to use',
    '1. Keep header rows exactly as written (column names matter for Import spreadsheet).',
    '2. Replace the Inventory / Ammo sample rows (or delete them) and add your own. Builds and Logs start empty — add rows when ready.',
    '3. Save as .xlsx (Excel or Google Sheets → File → Download → Microsoft Excel).',
    '4. In Materiel: Settings → Data → Import spreadsheet…',
    '5. Existing IDs are reused; new IDs create new rows. Summary / Round Counts are export-only (ignored on import).',
    '',
    'Logs drive wear',
    '• Session Logs are the source of truth for round counts. Prefer logging rounds here rather than inventing Lifetime rounds on Inventory.',
    '• Lifetime rounds / Rounds since clean on Inventory may seed opening balances on first import; after that, edit or delete Logs to change wear.',
    '• Builds are assembly / navigation — they are not a separate wear counter.',
    '',
    'Simple vs Advanced sheets',
    '• Simple (wear-first): fill Inventory (Barrel, Action as rifle, Pistol, Lower as AR, Trigger, Suppressor). Skip Builds until you unlock Advanced.',
    '• Advanced: also fill Builds (Action/Primary + Barrel + Chassis/Furniture; Optic / Suppressor optional). Log Build ID should match Builds ID.',
    '• Spare barrels: Inventory Type=Barrel with no parent build is fine in Simple — add Logs once a build exists (or import Builds later).',
    '',
    'Required columns',
    '• Inventory: ID, Type, Manufacturer (Serial required for Action / Lower / Pistol / Frame / serialized Suppressors).',
    '• Builds: Name, Action/Primary, Barrel (IDs must exist on Inventory). Chassis/Furniture optional — Materiel can placeholder.',
    '• Logs: Date (YYYY-MM-DD), Location, Rounds, plus Build ID and/or Barrel ID (Barrel ID alone only works when that barrel has exactly one build).',
    '• Ammo: Type (Factory|Handload), Cartridge, Qty, Acquired (YYYY-MM-DD).',
    '',
    'Types & platforms',
    '• Platforms: bolt_action, ar_pattern, pistol (comma-separate on Inventory).',
    '• Wear-oriented types: Barrel, Action (rifle), Pistol, Lower (AR), Frame, Trigger, Suppressor.',
    '• Muzzle type: Suppressor or Brake (Suppressor rows). Serial required when Muzzle type is Suppressor.',
    '• Session on Logs: Practice or Match. Place / % of Winner only for Match.',
    '',
    'Minimum bolt rifle (Advanced path)',
    '• Inventory: Action (Serial) + Barrel (Name + Cartridge) + optional Chassis',
    '• Builds: Name + Action/Primary + Barrel',
    '• Logs: Date + Location + Rounds + Build ID'
  ]
  lines.forEach((line, i) => {
    const cell = sheet.getCell(`B${4 + i}`)
    cell.value = line
    const heading =
      line === 'How to use' ||
      line === 'Logs drive wear' ||
      line === 'Simple vs Advanced sheets' ||
      line === 'Required columns' ||
      line === 'Types & platforms' ||
      line.startsWith('Minimum')
    cell.font = {
      name: 'Calibri',
      size: heading ? 13 : 11,
      bold: heading,
      color: { argb: `FF${BRAND_OD_DEEP}` }
    }
  })
  sheet.getColumn(2).width = 118
}

/** Blank template: Read me + headers + sample Inventory / Ammo rows. */
export async function buildMaterielSampleExcelBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Materiel'
  workbook.created = new Date()
  workbook.modified = new Date()

  addReadMe(workbook)

  const inventory = workbook.addWorksheet(EXCEL_SHEET.inventory, {
    properties: { tabColor: { argb: `FF${BRAND_SAND}` } }
  })
  inventory.addRow([...INVENTORY_HEADERS])
  styleHeaderRow(inventory.getRow(1))
  inventory.addRow([
    'bar-sample-1',
    'Barrel',
    'bolt_action',
    'Proof Research',
    null,
    'Proof 26 #1',
    '6.5 Creedmoor',
    null,
    'In Stock',
    null,
    0,
    0,
    1000,
    3000,
    8,
    'Shop',
    null,
    'Sample wear item — replace or delete'
  ])
  autosize(inventory)
  inventory.views = [{ state: 'frozen', ySplit: 1 }]
  inventory.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: INVENTORY_HEADERS.length }
  }

  const builds = workbook.addWorksheet(EXCEL_SHEET.builds)
  builds.addRow([...BUILDS_HEADERS])
  styleHeaderRow(builds.getRow(1))
  autosize(builds)
  builds.views = [{ state: 'frozen', ySplit: 1 }]

  const logs = workbook.addWorksheet(EXCEL_SHEET.logs, {
    properties: { tabColor: { argb: `FF${BRAND_OD}` } }
  })
  logs.addRow([...LOGS_HEADERS])
  styleHeaderRow(logs.getRow(1))
  autosize(logs)
  logs.views = [{ state: 'frozen', ySplit: 1 }]

  const ammo = workbook.addWorksheet(EXCEL_SHEET.ammo)
  ammo.addRow([...AMMO_HEADERS])
  styleHeaderRow(ammo.getRow(1))
  ammo.addRow([
    'ammo-sample-1',
    'Hornady ELD-M 140',
    'Factory',
    '6.5 Creedmoor',
    80,
    '2026-01-10',
    'Hornady',
    'LOT-SAMPLE',
    null,
    null,
    null,
    null,
    'Sample ammo lot — replace or delete'
  ])
  autosize(ammo)
  ammo.views = [{ state: 'frozen', ySplit: 1 }]

  const arrayBuffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(arrayBuffer)
}

/**
 * Shared Excel sheet names / headers for Materiel export, blank template, and import.
 * Keep in sync with export-excel sheet builders and excel-import parsers.
 */

export const EXCEL_SHEET = {
  summary: 'Summary',
  inventory: 'Inventory',
  builds: 'Builds',
  logs: 'Logs',
  roundCounts: 'Round Counts',
  ammo: 'Ammo',
  /** Guidance tab — blank template + sample workbook. */
  readMe: 'Read me'
} as const

/** @deprecated Use EXCEL_SHEET.readMe — kept for older workbooks that still use "Instructions". */
export const EXCEL_SHEET_INSTRUCTIONS_LEGACY = 'Instructions'

export const INVENTORY_HEADERS = [
  'ID',
  'Type',
  'Platforms',
  'Manufacturer',
  'Model',
  'Name',
  'Cartridge',
  'Serial',
  'Status',
  'Muzzle type',
  'Lifetime rounds',
  'Rounds since clean',
  'Maint. interval',
  'Barrel life',
  'Twist',
  'Gunsmith',
  'Value',
  'Notes'
] as const

export const BUILDS_HEADERS = [
  'ID',
  'Name',
  'Type',
  'Platform',
  'Action/Primary',
  'Barrel',
  'Chassis/Furniture',
  'Optic',
  'Suppressor',
  'Factory mfr',
  'Factory model',
  'Factory cartridge',
  'Notes'
] as const

export const LOGS_HEADERS = [
  'ID',
  'Date',
  'Year',
  'Build ID',
  'Barrel ID',
  'Location',
  'Rounds',
  'Session',
  'Cartridge',
  'Velocity',
  'Place',
  '% of Winner',
  'Ammo ID',
  'Notes'
] as const

export const AMMO_HEADERS = [
  'ID',
  'Label',
  'Type',
  'Cartridge',
  'Qty',
  'Acquired',
  'Manufacturer',
  'Lot',
  'Bullet mfr',
  'Powder mfr',
  'Primer mfr',
  'Case mfr',
  'Notes'
] as const

/** Columns that must exist for a successful import (others are optional). */
export const INVENTORY_REQUIRED_HEADERS = ['ID', 'Type', 'Manufacturer'] as const
export const BUILDS_REQUIRED_HEADERS = ['Name', 'Action/Primary', 'Barrel'] as const
export const LOGS_REQUIRED_HEADERS = ['Date', 'Location', 'Rounds'] as const
export const AMMO_REQUIRED_HEADERS = ['Type', 'Cartridge', 'Qty', 'Acquired'] as const

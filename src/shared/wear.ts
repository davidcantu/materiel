/**
 * Wear rules (product matrix north star).
 *
 * Logs (create / edit / delete) are the sole source of truth for round counts.
 * Builds are assembly / navigation only — never their own round counter.
 */

import type { PartType } from './parts'
import type { Platform } from './platforms'

/** Where rounds for a firearm row accumulate. */
export type WearTarget = 'self' | 'barrel'

export const WEAR_TARGETS: WearTarget[] = ['self', 'barrel']

export function isWearTarget(value: unknown): value is WearTarget {
  return value === 'self' || value === 'barrel'
}

export function normalizeWearTarget(value: unknown, fallback: WearTarget = 'self'): WearTarget {
  return isWearTarget(value) ? value : fallback
}

/**
 * Part types that may hold round counts + maintenance intervals from logs.
 * Build shells are never wear targets.
 */
export const WEAR_PART_TYPES: readonly PartType[] = [
  'Barrel',
  'Action', // Simple Rifle / bolt firearm row
  'Pistol',
  'Frame',
  'Lower', // Simple AR firearm row
  'Trigger',
  'Suppressor'
] as const

/** Types offered as Simple "firearm rows" (not spare barrels). */
export const SIMPLE_FIREARM_PART_TYPES: readonly PartType[] = [
  'Action',
  'Lower',
  'Pistol'
] as const

/** Inventory categories visible in Simple mode. */
export const SIMPLE_INVENTORY_PART_TYPES: readonly PartType[] = [
  'Barrel',
  'Action',
  'Lower',
  'Pistol',
  'Trigger',
  'Suppressor'
] as const

export function isWearPartType(type: PartType): boolean {
  return (WEAR_PART_TYPES as readonly string[]).includes(type)
}

export function isSimpleFirearmPartType(type: PartType): boolean {
  return (SIMPLE_FIREARM_PART_TYPES as readonly string[]).includes(type)
}

export function isSimpleInventoryPartType(type: PartType): boolean {
  return (SIMPLE_INVENTORY_PART_TYPES as readonly string[]).includes(type)
}

/** Simple UI labels for firearm rows. */
export function simpleFirearmLabel(type: PartType): string | null {
  switch (type) {
    case 'Action':
      return 'Rifle'
    case 'Lower':
      return 'AR'
    case 'Pistol':
      return 'Pistol'
    case 'Barrel':
      return 'Barrel'
    default:
      return null
  }
}

export function platformForSimpleFirearm(type: PartType): Platform | null {
  switch (type) {
    case 'Action':
      return 'bolt_action'
    case 'Lower':
      return 'ar_pattern'
    case 'Pistol':
      return 'pistol'
    default:
      return null
  }
}

/**
 * Default wear grain for a new item.
 * Spare barrels always wear on self; firearms default to barrel when a linked barrel exists later.
 */
export function defaultWearTarget(type: PartType): WearTarget {
  if (type === 'Barrel' || type === 'Trigger' || type === 'Suppressor') return 'self'
  return 'self'
}

/** Marker written into notes when promote synthesizes furniture stubs. */
export const STUB_FURNITURE_NOTE = '<!--materiel:stub-furniture-->'

export function isStubFurniturePart(part: {
  type: PartType
  notes?: string | null
}): boolean {
  if (part.type !== 'Chassis' && part.type !== 'Upper' && part.type !== 'Handguard') {
    return false
  }
  return Boolean(part.notes?.includes(STUB_FURNITURE_NOTE))
}

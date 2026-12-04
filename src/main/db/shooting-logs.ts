/**
 * Shooting log CRUD with atomic side effects (software-spec §7.2).
 *
 * Add / update / delete adjusts part round counts and ammo quantity
 * inside a single SQLite transaction.
 *
 * Logs are the sole source of truth for wear. Builds are never wear targets;
 * system.total_rounds is a session aggregate for that build shell only.
 */

import { randomUUID } from 'crypto'
import type Database from 'better-sqlite3-multiple-ciphers'
import { isWearPartType, normalizeWearTarget } from '../../shared/wear'
import type {
  NewShootingLogInput,
  PartType,
  SessionType,
  ShootingLog,
  UpdateShootingLogInput
} from './types'

type SystemRow = {
  id: string
  action_id: string
  barrel_id: string
  suppressor_id: string | null
}

type PartRow = {
  id: string
  type: string
  wear_target: string | null
  linked_barrel_id: string | null
  total_round_count: number
  rounds_after_cleaning: number
}

type LogRow = {
  id: string
  system_id: string | null
  barrel_id: string | null
  ammo_id: string | null
  cartridge: string | null
  date: string
  location: string
  rounds_fired: number
  velocity: number | null
  session_type: SessionType
  placement: number | null
  percent_of_winner: number | null
  notes: string | null
  created_at: string
  updated_at: string
}

function nowIso(): string {
  return new Date().toISOString()
}

function isRoundTrackedType(type: string): boolean {
  return isWearPartType(type as PartType) || type === 'BCG'
}

function normalizePlacement(value: number | null | undefined): number | null {
  if (value == null) return null
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1) {
    throw new Error('Placement must be a whole number ≥ 1')
  }
  return value
}

function normalizePercentOfWinner(value: number | null | undefined): number | null {
  if (value == null) return null
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error('% of Winner must be between 0 and 100')
  }
  // Persist at 3-decimal precision.
  return Math.round(value * 1000) / 1000
}

function mapLog(row: LogRow): ShootingLog {
  return {
    id: row.id,
    systemId: row.system_id,
    barrelId: row.barrel_id,
    ammoId: row.ammo_id,
    cartridge: row.cartridge,
    date: row.date,
    location: row.location,
    roundsFired: row.rounds_fired,
    velocity: row.velocity,
    sessionType: row.session_type,
    placement: row.placement ?? null,
    percentOfWinner: row.percent_of_winner ?? null,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function getSystem(db: Database.Database, systemId: string): SystemRow {
  const row = db
    .prepare(`SELECT id, action_id, barrel_id, suppressor_id FROM systems WHERE id = ?`)
    .get(systemId) as SystemRow | undefined
  if (!row) {
    throw new Error(`System not found: ${systemId}`)
  }
  return row
}

function getMiscPartIds(db: Database.Database, systemId: string): string[] {
  const rows = db
    .prepare(`SELECT part_id FROM system_misc_parts WHERE system_id = ? ORDER BY position ASC`)
    .all(systemId) as Array<{ part_id: string }>
  return rows.map((r) => r.part_id)
}

/**
 * Resolve wear items for a build session.
 * Firearm grain is exclusive (self XOR barrel). Suppressor + Trigger always wear when present.
 */
export function resolveSystemWearPartIds(db: Database.Database, system: SystemRow): string[] {
  const ids = new Set<string>()
  const primary = db
    .prepare(
      `SELECT id, type, wear_target, linked_barrel_id, total_round_count, rounds_after_cleaning
       FROM parts WHERE id = ?`
    )
    .get(system.action_id) as PartRow | undefined

  if (primary && isRoundTrackedType(primary.type)) {
    const target = normalizeWearTarget(primary.wear_target, 'self')
    if (target === 'barrel') {
      const barrelId = primary.linked_barrel_id || system.barrel_id
      if (barrelId) ids.add(barrelId)
    } else {
      ids.add(primary.id)
      // Single-core pistol: action_id === barrel_id — already covered.
    }
  }

  if (system.suppressor_id) ids.add(system.suppressor_id)

  for (const miscId of getMiscPartIds(db, system.id)) {
    const misc = db
      .prepare(`SELECT id, type FROM parts WHERE id = ?`)
      .get(miscId) as { id: string; type: string } | undefined
    if (misc && (misc.type === 'Trigger' || misc.type === 'Suppressor' || misc.type === 'BCG')) {
      ids.add(misc.id)
    }
  }

  return [...ids]
}

/**
 * Lifetime round totals are always recomputed from logs (SoT).
 * This delta only adjusts rounds-since-maintenance.
 */
function applyMaintenanceRoundDelta(
  db: Database.Database,
  partIds: string[],
  delta: number
): void {
  if (delta === 0 || partIds.length === 0) return

  const select = db.prepare(
    `SELECT id, type, wear_target, linked_barrel_id, total_round_count, rounds_after_cleaning
     FROM parts WHERE id = ?`
  )
  const update = db.prepare(
    `UPDATE parts
     SET rounds_after_cleaning = @after,
         updated_at = @updatedAt
     WHERE id = @id`
  )

  for (const id of partIds) {
    const part = select.get(id) as PartRow | undefined
    if (!part || !isRoundTrackedType(part.type)) continue

    const after = Math.max(0, part.rounds_after_cleaning + delta)
    update.run({ id, after, updatedAt: nowIso() })
  }
}

/** Wear part ids that received rounds for a stored log row. */
export function resolveLogWearPartIds(
  db: Database.Database,
  systemId: string | null,
  barrelId: string | null
): string[] {
  if (systemId) {
    const row = db
      .prepare(`SELECT id, action_id, barrel_id, suppressor_id FROM systems WHERE id = ?`)
      .get(systemId) as SystemRow | undefined
    if (row) return resolveSystemWearPartIds(db, row)
  }
  if (barrelId) return [barrelId]
  return []
}

/**
 * Recompute `total_round_count` for every wear part as the sum of log rounds
 * that targeted it. Logs remain the sole source of truth for lifetime wear.
 * Does not touch rounds_after_cleaning (maintenance resets are separate).
 */
export function recomputePartRoundTotals(db: Database.Database): void {
  const totals = new Map<string, number>()
  const logs = db
    .prepare(
      `SELECT system_id, barrel_id, rounds_fired FROM shooting_logs
       ORDER BY date ASC, created_at ASC`
    )
    .all() as Array<{ system_id: string | null; barrel_id: string | null; rounds_fired: number }>

  for (const log of logs) {
    const targets = resolveLogWearPartIds(db, log.system_id, log.barrel_id)
    for (const id of targets) {
      totals.set(id, (totals.get(id) ?? 0) + log.rounds_fired)
    }
  }

  const wearParts = db
    .prepare(`SELECT id, type FROM parts`)
    .all() as Array<{ id: string; type: string }>
  const update = db.prepare(
    `UPDATE parts SET total_round_count = @total, updated_at = @updatedAt WHERE id = @id`
  )
  const updatedAt = nowIso()
  for (const part of wearParts) {
    if (!isRoundTrackedType(part.type)) continue
    update.run({ id: part.id, total: totals.get(part.id) ?? 0, updatedAt })
  }
}

/** Rebuild session aggregates on build shells from logs (not wear). */
export function recomputeSystemRoundTotals(db: Database.Database): void {
  db.prepare(`UPDATE systems SET total_rounds = 0`).run()
  const rows = db
    .prepare(
      `SELECT system_id AS id, SUM(rounds_fired) AS rounds
       FROM shooting_logs
       WHERE system_id IS NOT NULL
       GROUP BY system_id`
    )
    .all() as Array<{ id: string; rounds: number }>
  const update = db.prepare(
    `UPDATE systems SET total_rounds = @rounds, updated_at = @updatedAt WHERE id = @id`
  )
  const updatedAt = nowIso()
  for (const row of rows) {
    update.run({ id: row.id, rounds: row.rounds ?? 0, updatedAt })
  }
}

function syncWearCachesFromLogs(db: Database.Database): void {
  recomputePartRoundTotals(db)
  recomputeSystemRoundTotals(db)
}

function applyAmmoDelta(
  db: Database.Database,
  ammoId: string | null | undefined,
  delta: number
): void {
  if (!ammoId || ammoId === 'manual' || delta === 0) return

  const ammo = db.prepare(`SELECT id, quantity FROM ammo_inventory WHERE id = ?`).get(ammoId) as
    | { id: string; quantity: number }
    | undefined

  if (!ammo) {
    // On delete/update reverse: ammo may already be gone — ignore restore if missing.
    if (delta > 0) return
    throw new Error(`Ammo inventory not found: ${ammoId}`)
  }

  const next = ammo.quantity + delta
  if (next <= 0) {
    db.prepare(`DELETE FROM ammo_inventory WHERE id = ?`).run(ammoId)
  } else {
    db.prepare(`UPDATE ammo_inventory SET quantity = ?, updated_at = ? WHERE id = ?`).run(
      next,
      nowIso(),
      ammoId
    )
  }
}

function applyLogSideEffects(
  db: Database.Database,
  systemId: string,
  roundsFired: number,
  ammoId: string | null | undefined,
  direction: 1 | -1
): void {
  const system = getSystem(db, systemId)
  const parts = resolveSystemWearPartIds(db, system)
  applyMaintenanceRoundDelta(db, parts, direction * roundsFired)
  applyAmmoDelta(db, ammoId, direction * -1 * roundsFired)
}

/** When the build is gone, only the recorded wear part (and ammo) can be adjusted. */
function applyLogSideEffectsForLog(
  db: Database.Database,
  systemId: string | null,
  barrelId: string | null,
  roundsFired: number,
  ammoId: string | null | undefined,
  direction: 1 | -1
): void {
  if (systemId) {
    applyLogSideEffects(db, systemId, roundsFired, ammoId, direction)
    return
  }
  if (barrelId) {
    applyMaintenanceRoundDelta(db, [barrelId], direction * roundsFired)
  }
  applyAmmoDelta(db, ammoId, direction * -1 * roundsFired)
}

function assertWearPart(db: Database.Database, wearPartId: string): PartRow {
  const part = db
    .prepare(
      `SELECT id, type, wear_target, linked_barrel_id, total_round_count, rounds_after_cleaning
       FROM parts WHERE id = ?`
    )
    .get(wearPartId) as PartRow | undefined
  if (!part) throw new Error(`Wear item not found: ${wearPartId}`)
  if (!isRoundTrackedType(part.type)) {
    throw new Error('Logs can only target wear items (barrel, firearm, trigger, suppressor)')
  }
  return part
}

/** Resolve the part id that stores wear for a standalone log (no build). */
function resolveStandaloneWearPartId(db: Database.Database, wearPartId: string): string {
  const part = assertWearPart(db, wearPartId)
  const target = normalizeWearTarget(part.wear_target, 'self')
  if (target === 'barrel') {
    const linked = part.linked_barrel_id
    if (!linked) {
      throw new Error('This firearm tracks wear on a barrel — link a barrel before logging')
    }
    assertWearPart(db, linked)
    return linked
  }
  return part.id
}

function resolveMatchFields(
  sessionType: SessionType,
  placement: number | null | undefined,
  percentOfWinner: number | null | undefined
): { placement: number | null; percentOfWinner: number | null } {
  if (sessionType !== 'Match') {
    return { placement: null, percentOfWinner: null }
  }
  return {
    placement: normalizePlacement(placement),
    percentOfWinner: normalizePercentOfWinner(percentOfWinner)
  }
}

export function getShootingLog(db: Database.Database, id: string): ShootingLog | null {
  const row = db.prepare(`SELECT * FROM shooting_logs WHERE id = ?`).get(id) as LogRow | undefined
  return row ? mapLog(row) : null
}

export function listShootingLogs(db: Database.Database): ShootingLog[] {
  const rows = db
    .prepare(`SELECT * FROM shooting_logs ORDER BY date DESC, created_at DESC`)
    .all() as LogRow[]
  return rows.map(mapLog)
}

export function addShootingLog(db: Database.Database, input: NewShootingLogInput): ShootingLog {
  if (input.roundsFired < 0) {
    throw new Error('roundsFired must be >= 0')
  }

  const systemId = input.systemId?.trim() || null
  const wearPartId = input.wearPartId?.trim() || null
  if (!systemId && !wearPartId) {
    throw new Error('Log a session against a build or a wear item')
  }

  const run = db.transaction(() => {
    const id = input.id ?? randomUUID()
    const createdAt = nowIso()
    const sessionType: SessionType = input.sessionType ?? 'Practice'
    const ammoId = input.ammoId && input.ammoId !== 'manual' ? input.ammoId : null
    const match = resolveMatchFields(sessionType, input.placement, input.percentOfWinner)

    let barrelId: string | null = null
    if (systemId) {
      const system = getSystem(db, systemId)
      barrelId = system.barrel_id
      // Optional wearPartId on a build session still records against system wear set.
    } else if (wearPartId) {
      barrelId = resolveStandaloneWearPartId(db, wearPartId)
    }

    db.prepare(
      `INSERT INTO shooting_logs (
        id, system_id, barrel_id, ammo_id, cartridge, date, location,
        rounds_fired, velocity, session_type, placement, percent_of_winner,
        notes, created_at, updated_at
      ) VALUES (
        @id, @systemId, @barrelId, @ammoId, @cartridge, @date, @location,
        @roundsFired, @velocity, @sessionType, @placement, @percentOfWinner,
        @notes, @createdAt, @updatedAt
      )`
    ).run({
      id,
      systemId,
      barrelId,
      ammoId,
      cartridge: input.cartridge ?? null,
      date: input.date,
      location: input.location,
      roundsFired: input.roundsFired,
      velocity: input.velocity ?? null,
      sessionType,
      placement: match.placement,
      percentOfWinner: match.percentOfWinner,
      notes: input.notes ?? null,
      createdAt,
      updatedAt: createdAt
    })

    if (systemId) {
      applyLogSideEffects(db, systemId, input.roundsFired, ammoId, 1)
    } else {
      applyLogSideEffectsForLog(db, null, barrelId, input.roundsFired, ammoId, 1)
    }
    syncWearCachesFromLogs(db)

    return getShootingLog(db, id)!
  })

  return run()
}

export function deleteShootingLog(db: Database.Database, id: string): void {
  const run = db.transaction(() => {
    const existing = getShootingLog(db, id)
    if (!existing) {
      throw new Error(`Shooting log not found: ${id}`)
    }

    applyLogSideEffectsForLog(
      db,
      existing.systemId,
      existing.barrelId,
      existing.roundsFired,
      existing.ammoId,
      -1
    )
    db.prepare(`DELETE FROM shooting_logs WHERE id = ?`).run(id)
    syncWearCachesFromLogs(db)
  })

  run()
}

export function updateShootingLog(
  db: Database.Database,
  input: UpdateShootingLogInput
): ShootingLog {
  const run = db.transaction(() => {
    const existing = getShootingLog(db, input.id)
    if (!existing) {
      throw new Error(`Shooting log not found: ${input.id}`)
    }

    // Reverse old side effects, then apply new (§7.2 update).
    applyLogSideEffectsForLog(
      db,
      existing.systemId,
      existing.barrelId,
      existing.roundsFired,
      existing.ammoId,
      -1
    )

    const systemId =
      input.systemId !== undefined ? input.systemId?.trim() || null : existing.systemId
    const wearPartId = input.wearPartId?.trim() || null
    if (!systemId && !wearPartId && !existing.barrelId) {
      throw new Error('Assign this session to a build or wear item before editing')
    }

    const roundsFired = input.roundsFired ?? existing.roundsFired
    if (roundsFired < 0) {
      throw new Error('roundsFired must be >= 0')
    }

    const ammoIdRaw = input.ammoId !== undefined ? input.ammoId : existing.ammoId
    const ammoId = ammoIdRaw && ammoIdRaw !== 'manual' ? ammoIdRaw : null
    const sessionType = input.sessionType ?? existing.sessionType
    const match = resolveMatchFields(
      sessionType,
      input.placement !== undefined ? input.placement : existing.placement,
      input.percentOfWinner !== undefined ? input.percentOfWinner : existing.percentOfWinner
    )
    const updatedAt = nowIso()

    let barrelId: string | null = existing.barrelId
    if (systemId) {
      barrelId = getSystem(db, systemId).barrel_id
    } else if (wearPartId) {
      barrelId = resolveStandaloneWearPartId(db, wearPartId)
    }

    db.prepare(
      `UPDATE shooting_logs SET
        system_id = @systemId,
        barrel_id = @barrelId,
        ammo_id = @ammoId,
        cartridge = @cartridge,
        date = @date,
        location = @location,
        rounds_fired = @roundsFired,
        velocity = @velocity,
        session_type = @sessionType,
        placement = @placement,
        percent_of_winner = @percentOfWinner,
        notes = @notes,
        updated_at = @updatedAt
      WHERE id = @id`
    ).run({
      id: input.id,
      systemId,
      barrelId,
      ammoId,
      cartridge: input.cartridge !== undefined ? input.cartridge : existing.cartridge,
      date: input.date ?? existing.date,
      location: input.location ?? existing.location,
      roundsFired,
      velocity: input.velocity !== undefined ? input.velocity : existing.velocity,
      sessionType,
      placement: match.placement,
      percentOfWinner: match.percentOfWinner,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      updatedAt
    })

    if (systemId) {
      applyLogSideEffects(db, systemId, roundsFired, ammoId, 1)
    } else {
      applyLogSideEffectsForLog(db, null, barrelId, roundsFired, ammoId, 1)
    }
    syncWearCachesFromLogs(db)
    return getShootingLog(db, input.id)!
  })

  return run()
}

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'
import type Database from 'better-sqlite3-multiple-ciphers'
import { openTestDatabase } from '../connection'
import { createPart, getPart, updatePart } from '../parts'
import { ensureLocalProfile, getProfile, updateProfile } from '../profile'
import {
  addShootingLog,
  deleteShootingLog,
  listShootingLogs,
  recomputePartRoundTotals
} from '../shooting-logs'
import { createCustomSystem, promotePartToBuild } from '../systems'

const dirs: string[] = []

afterEach(() => {
  while (dirs.length) {
    const dir = dirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function setup(): Database.Database {
  const dir = mkdtempSync(join(tmpdir(), 'materiel-wear-'))
  dirs.push(dir)
  return openTestDatabase(join(dir, 'test.db'))
}

test('profile appMode defaults simple for new profiles; toggle keeps data', () => {
  const db = setup()
  try {
    const profile = ensureLocalProfile(db)
    assert.equal(profile.appMode, 'simple')
    const advanced = updateProfile(db, { appMode: 'advanced', onboardingComplete: true })
    assert.equal(advanced.appMode, 'advanced')
    assert.equal(getProfile(db)?.appMode, 'advanced')
    updateProfile(db, { appMode: 'simple' })
    assert.equal(getProfile(db)?.appMode, 'simple')
  } finally {
    db.close()
  }
})

test('standalone spare barrel can be logged without a build', () => {
  const db = setup()
  try {
    const barrel = createPart(db, {
      manufacturer: 'Proof',
      type: 'Barrel',
      name: 'Spare 26',
      caliber: '6.5 Creedmoor',
      gunsmith: 'Shop'
    })
    addShootingLog(db, {
      wearPartId: barrel.id,
      date: '2026-12-01',
      location: 'Range',
      roundsFired: 25,
      cartridge: '6.5 Creedmoor'
    })
    assert.equal(getPart(db, barrel.id)?.totalRoundCount, 25)
    assert.equal(listShootingLogs(db)[0]?.systemId, null)
    assert.equal(listShootingLogs(db)[0]?.barrelId, barrel.id)
  } finally {
    db.close()
  }
})

test('promote pistol keeps wear rounds on the wear item', () => {
  const db = setup()
  try {
    const pistol = createPart(db, {
      manufacturer: 'Glock',
      type: 'Pistol',
      model: '19',
      serialNumber: 'G19-1',
      caliber: '9mm',
      platforms: ['pistol']
    })
    addShootingLog(db, {
      wearPartId: pistol.id,
      date: '2026-12-02',
      location: 'Bay',
      roundsFired: 40,
      cartridge: '9mm'
    })
    assert.equal(getPart(db, pistol.id)?.totalRoundCount, 40)

    const build = promotePartToBuild(db, pistol.id)
    assert.equal(build.actionId, pistol.id)
    assert.equal(getPart(db, pistol.id)?.totalRoundCount, 40)

    addShootingLog(db, {
      systemId: build.id,
      date: '2026-12-03',
      location: 'Bay',
      roundsFired: 10
    })
    assert.equal(getPart(db, pistol.id)?.totalRoundCount, 50)
  } finally {
    db.close()
  }
})

test('recomputePartRoundTotals restores lifetime wear from logs (SoT)', () => {
  const db = setup()
  try {
    const barrel = createPart(db, {
      manufacturer: 'Proof',
      type: 'Barrel',
      name: 'SoT',
      caliber: '6mm',
      gunsmith: 'Shop'
    })
    addShootingLog(db, {
      wearPartId: barrel.id,
      date: '2026-12-01',
      location: 'Range',
      roundsFired: 30,
      cartridge: '6mm'
    })
    addShootingLog(db, {
      id: 'log-2',
      wearPartId: barrel.id,
      date: '2026-12-02',
      location: 'Range',
      roundsFired: 20,
      cartridge: '6mm'
    })
    assert.equal(getPart(db, barrel.id)?.totalRoundCount, 50)

    // Corrupt the cache — recompute must restore from logs.
    db.prepare(`UPDATE parts SET total_round_count = 999 WHERE id = ?`).run(barrel.id)
    recomputePartRoundTotals(db)
    assert.equal(getPart(db, barrel.id)?.totalRoundCount, 50)

    deleteShootingLog(db, 'log-2')
    assert.equal(getPart(db, barrel.id)?.totalRoundCount, 30)
  } finally {
    db.close()
  }
})

test('firearm wear_target barrel bumps only the linked barrel', () => {
  const db = setup()
  try {
    const action = createPart(db, {
      manufacturer: 'Impact',
      type: 'Action',
      model: '737R',
      serialNumber: 'A1'
    })
    const barrel = createPart(db, {
      manufacturer: 'Proof',
      type: 'Barrel',
      name: 'Tube',
      caliber: '6mm',
      gunsmith: 'Shop'
    })
    const chassis = createPart(db, {
      manufacturer: 'MDT',
      type: 'Chassis',
      model: 'ACC'
    })
    updatePart(db, action.id, { wearTarget: 'self' })
    const system = createCustomSystem(db, {
      name: 'Rifle',
      platform: 'bolt_action',
      actionId: action.id,
      barrelId: barrel.id,
      chassisId: chassis.id
    })
    // createCustomSystem syncs primary wear to barrel for multi-part builds.
    assert.equal(getPart(db, action.id)?.wearTarget, 'barrel')

    addShootingLog(db, {
      systemId: system.id,
      date: '2026-12-04',
      location: 'Range',
      roundsFired: 15
    })
    assert.equal(getPart(db, barrel.id)?.totalRoundCount, 15)
    assert.equal(getPart(db, action.id)?.totalRoundCount, 0)
  } finally {
    db.close()
  }
})

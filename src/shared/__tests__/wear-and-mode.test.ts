import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeAppMode, showBuildsNav } from '../app-mode'
import {
  defaultWearTarget,
  isSimpleFirearmPartType,
  isSimpleInventoryPartType,
  isStubFurniturePart,
  isWearPartType,
  simpleFirearmLabel,
  STUB_FURNITURE_NOTE
} from '../wear'

test('showBuildsNav is Advanced-only', () => {
  assert.equal(showBuildsNav('simple'), false)
  assert.equal(showBuildsNav('advanced'), true)
  assert.equal(normalizeAppMode('nope'), 'simple')
  assert.equal(normalizeAppMode('advanced'), 'advanced')
})

test('wear taxonomy matches product matrix', () => {
  assert.equal(isWearPartType('Barrel'), true)
  assert.equal(isWearPartType('Action'), true)
  assert.equal(isWearPartType('Pistol'), true)
  assert.equal(isWearPartType('Lower'), true)
  assert.equal(isWearPartType('Trigger'), true)
  assert.equal(isWearPartType('Suppressor'), true)
  assert.equal(isWearPartType('Optic'), false)
  assert.equal(isWearPartType('Upper'), false)
  assert.equal(isWearPartType('Chassis'), false)

  assert.equal(isSimpleFirearmPartType('Action'), true)
  assert.equal(isSimpleFirearmPartType('Barrel'), false)
  assert.equal(isSimpleInventoryPartType('Barrel'), true)
  assert.equal(isSimpleInventoryPartType('Chassis'), false)

  assert.equal(simpleFirearmLabel('Action'), 'Rifle')
  assert.equal(simpleFirearmLabel('Lower'), 'AR')
  assert.equal(defaultWearTarget('Barrel'), 'self')
  assert.equal(
    isStubFurniturePart({ type: 'Chassis', notes: STUB_FURNITURE_NOTE }),
    true
  )
  assert.equal(isStubFurniturePart({ type: 'Barrel', notes: STUB_FURNITURE_NOTE }), false)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DASHBOARD_PANEL_IDS } from '../dashboard'
import {
  DASHBOARD_ITEM_IDS,
  DEFAULT_DASHBOARD_LAYOUT,
  dashboardLayoutsEqual,
  layoutFromVisiblePanels,
  moveDashboardItem,
  normalizeDashboardLayout,
  nudgeDashboardItem,
  setDashboardItemVisible,
  visibleDashboardItems
} from '../dashboard-layout'

test('normalizeDashboardLayout falls back to the default for junk input', () => {
  for (const raw of [null, undefined, 'x', 42, [], { order: 'nope' }]) {
    const layout = normalizeDashboardLayout(raw)
    assert.deepEqual(layout.order, [...DASHBOARD_ITEM_IDS])
    assert.deepEqual(layout.hidden, [])
  }
})

test('normalizeDashboardLayout drops unknown and duplicate ids and appends new sections', () => {
  const layout = normalizeDashboardLayout({
    order: ['milestones', 'bogus', 'keyMetrics', 'milestones', 7],
    hidden: ['gaps', 'gaps', 'bogus']
  })
  assert.deepEqual(layout.order.slice(0, 2), ['milestones', 'keyMetrics'])
  assert.equal(layout.order.length, DASHBOARD_ITEM_IDS.length)
  assert.equal(new Set(layout.order).size, DASHBOARD_ITEM_IDS.length)
  assert.deepEqual(layout.hidden, ['gaps'])
})

test('layoutFromVisiblePanels migrates the v1 visible-panel list', () => {
  const layout = layoutFromVisiblePanels(['matchCadence', 'milestones'])
  assert.deepEqual(layout.order, [...DASHBOARD_ITEM_IDS])
  const visible = visibleDashboardItems(layout)
  assert.deepEqual(visible, ['gettingStarted', 'keyMetrics', 'matchCadence', 'milestones'])
  assert.equal(layout.hidden.length, DASHBOARD_PANEL_IDS.length - 2)
})

test('layoutFromVisiblePanels ignores v1 data with no known panels', () => {
  assert.ok(dashboardLayoutsEqual(layoutFromVisiblePanels(['x']), DEFAULT_DASHBOARD_LAYOUT))
  assert.ok(dashboardLayoutsEqual(layoutFromVisiblePanels(null), DEFAULT_DASHBOARD_LAYOUT))
})

test('setDashboardItemVisible hides and shows without touching order', () => {
  const hidden = setDashboardItemVisible(DEFAULT_DASHBOARD_LAYOUT, 'keyMetrics', false)
  assert.deepEqual(hidden.hidden, ['keyMetrics'])
  assert.ok(!visibleDashboardItems(hidden).includes('keyMetrics'))
  const shown = setDashboardItemVisible(hidden, 'keyMetrics', true)
  assert.deepEqual(shown.hidden, [])
  assert.deepEqual(shown.order, DEFAULT_DASHBOARD_LAYOUT.order)
  assert.deepEqual(DEFAULT_DASHBOARD_LAYOUT.hidden, [], 'default layout is not mutated')
})

test('moveDashboardItem moves to an index and clamps at the ends', () => {
  const toTop = moveDashboardItem(DEFAULT_DASHBOARD_LAYOUT, 'milestones', 0)
  assert.equal(toTop.order[0], 'milestones')
  assert.equal(toTop.order.length, DASHBOARD_ITEM_IDS.length)
  const toEnd = moveDashboardItem(DEFAULT_DASHBOARD_LAYOUT, 'gettingStarted', 999)
  assert.equal(toEnd.order.at(-1), 'gettingStarted')
  const below = moveDashboardItem(DEFAULT_DASHBOARD_LAYOUT, 'gettingStarted', -5)
  assert.equal(below.order[0], 'gettingStarted')
})

test('nudgeDashboardItem steps one place and stops at the edges', () => {
  const down = nudgeDashboardItem(DEFAULT_DASHBOARD_LAYOUT, 'gettingStarted', 1)
  assert.deepEqual(down.order.slice(0, 2), ['keyMetrics', 'gettingStarted'])
  const up = nudgeDashboardItem(down, 'gettingStarted', -1)
  assert.ok(dashboardLayoutsEqual(up, DEFAULT_DASHBOARD_LAYOUT))
  const stuck = nudgeDashboardItem(DEFAULT_DASHBOARD_LAYOUT, 'gettingStarted', -1)
  assert.ok(dashboardLayoutsEqual(stuck, DEFAULT_DASHBOARD_LAYOUT))
})

test('dashboardLayoutsEqual ignores hidden order but not display order', () => {
  const a = { order: [...DASHBOARD_ITEM_IDS], hidden: ['gaps', 'milestones'] as const }
  const b = { order: [...DASHBOARD_ITEM_IDS], hidden: ['milestones', 'gaps'] as const }
  assert.ok(dashboardLayoutsEqual({ ...a, hidden: [...a.hidden] }, { ...b, hidden: [...b.hidden] }))
  const swapped = moveDashboardItem(DEFAULT_DASHBOARD_LAYOUT, 'keyMetrics', 0)
  assert.ok(!dashboardLayoutsEqual(swapped, DEFAULT_DASHBOARD_LAYOUT))
})

/**
 * Dashboard layout: which sections show and in what order. Pure logic, shared by the
 * renderer (persistence + UI) and tests. Sections the app adds later appear for
 * existing users at the end of their order, visible.
 */

import { DASHBOARD_PANEL_IDS, DASHBOARD_PANEL_LABELS, type DashboardPanelId } from './dashboard'

export const DASHBOARD_ITEM_IDS = ['gettingStarted', 'keyMetrics', ...DASHBOARD_PANEL_IDS] as const

export type DashboardItemId = (typeof DASHBOARD_ITEM_IDS)[number]

export const DASHBOARD_ITEM_LABELS: Record<DashboardItemId, string> = {
  gettingStarted: 'Getting started',
  keyMetrics: 'Key metrics',
  ...DASHBOARD_PANEL_LABELS
}

export type DashboardLayout = {
  /** Every known section, in display order. */
  order: DashboardItemId[]
  /** Sections the user turned off. */
  hidden: DashboardItemId[]
}

export const DEFAULT_DASHBOARD_LAYOUT: DashboardLayout = {
  order: [...DASHBOARD_ITEM_IDS],
  hidden: []
}

const KNOWN = new Set<string>(DASHBOARD_ITEM_IDS)

function isItemId(value: unknown): value is DashboardItemId {
  return typeof value === 'string' && KNOWN.has(value)
}

function uniqueIds(raw: unknown): DashboardItemId[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<DashboardItemId>()
  for (const value of raw) {
    if (isItemId(value)) seen.add(value)
  }
  return [...seen]
}

/** Coerce stored data into a complete layout: drops unknown ids, appends missing ones. */
export function normalizeDashboardLayout(raw: unknown): DashboardLayout {
  if (!raw || typeof raw !== 'object') return cloneLayout(DEFAULT_DASHBOARD_LAYOUT)
  const record = raw as { order?: unknown; hidden?: unknown }
  const order = uniqueIds(record.order)
  for (const id of DASHBOARD_ITEM_IDS) {
    if (!order.includes(id)) order.push(id)
  }
  return { order, hidden: uniqueIds(record.hidden) }
}

/**
 * Convert the v1 preference (a list of visible panels; KPIs and getting started were
 * always on) into a layout with the default order.
 */
export function layoutFromVisiblePanels(raw: unknown): DashboardLayout {
  if (!Array.isArray(raw)) return cloneLayout(DEFAULT_DASHBOARD_LAYOUT)
  const visible = new Set(raw.filter((value): value is string => typeof value === 'string'))
  const anyKnown = DASHBOARD_PANEL_IDS.some((id) => visible.has(id))
  if (!anyKnown) return cloneLayout(DEFAULT_DASHBOARD_LAYOUT)
  const hidden: DashboardItemId[] = DASHBOARD_PANEL_IDS.filter(
    (id: DashboardPanelId) => !visible.has(id)
  )
  return { order: [...DASHBOARD_ITEM_IDS], hidden }
}

export function visibleDashboardItems(layout: DashboardLayout): DashboardItemId[] {
  const hidden = new Set(layout.hidden)
  return layout.order.filter((id) => !hidden.has(id))
}

export function isDashboardItemVisible(layout: DashboardLayout, id: DashboardItemId): boolean {
  return !layout.hidden.includes(id)
}

export function setDashboardItemVisible(
  layout: DashboardLayout,
  id: DashboardItemId,
  visible: boolean
): DashboardLayout {
  const hidden = layout.hidden.filter((h) => h !== id)
  if (!visible) hidden.push(id)
  return { order: [...layout.order], hidden }
}

/** Move a section to a new index in the order (clamped to the ends). */
export function moveDashboardItem(
  layout: DashboardLayout,
  id: DashboardItemId,
  toIndex: number
): DashboardLayout {
  const from = layout.order.indexOf(id)
  if (from === -1) return cloneLayout(layout)
  const order = layout.order.filter((item) => item !== id)
  const target = Math.max(0, Math.min(order.length, Math.trunc(toIndex)))
  order.splice(target, 0, id)
  return { order, hidden: [...layout.hidden] }
}

/** Move a section one step up (-1) or down (+1). */
export function nudgeDashboardItem(
  layout: DashboardLayout,
  id: DashboardItemId,
  delta: -1 | 1
): DashboardLayout {
  const from = layout.order.indexOf(id)
  if (from === -1) return cloneLayout(layout)
  return moveDashboardItem(layout, id, from + delta)
}

export function dashboardLayoutsEqual(a: DashboardLayout, b: DashboardLayout): boolean {
  const sameOrder = a.order.length === b.order.length && a.order.every((id, i) => id === b.order[i])
  const ha = new Set(a.hidden)
  const sameHidden = ha.size === new Set(b.hidden).size && b.hidden.every((id) => ha.has(id))
  return sameOrder && sameHidden
}

function cloneLayout(layout: DashboardLayout): DashboardLayout {
  return { order: [...layout.order], hidden: [...layout.hidden] }
}

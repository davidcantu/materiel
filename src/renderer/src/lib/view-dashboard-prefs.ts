/**
 * Persist the dashboard layout (section order and visibility) in localStorage.
 * v1 stored only a list of visible panels; it is migrated on first load.
 */

import {
  layoutFromVisiblePanels,
  normalizeDashboardLayout,
  type DashboardLayout
} from '../../../shared/dashboard-layout'

const KEY = 'materiel.dashboardLayout.v2'
const LEGACY_PANELS_KEY = 'materiel.dashboardPanels.v1'

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

export function loadDashboardLayout(): DashboardLayout {
  const stored = readJson(KEY)
  if (stored) return normalizeDashboardLayout(stored)
  return layoutFromVisiblePanels(readJson(LEGACY_PANELS_KEY))
}

export function saveDashboardLayout(layout: DashboardLayout): void {
  localStorage.setItem(KEY, JSON.stringify(normalizeDashboardLayout(layout)))
}

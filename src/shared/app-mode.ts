/** Simple vs Advanced app mode (product matrix). */

export type AppMode = 'simple' | 'advanced'

export const APP_MODES: AppMode[] = ['simple', 'advanced']

export const APP_MODE_LABELS: Record<AppMode, string> = {
  simple: 'Simple',
  advanced: 'Advanced'
}

export function isAppMode(value: unknown): value is AppMode {
  return value === 'simple' || value === 'advanced'
}

export function normalizeAppMode(value: unknown, fallback: AppMode = 'simple'): AppMode {
  return isAppMode(value) ? value : fallback
}

/** Builds nav is the only section hard-hidden in Simple. */
export function showBuildsNav(mode: AppMode): boolean {
  return mode === 'advanced'
}

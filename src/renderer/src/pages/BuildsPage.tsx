import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AmmoInventoryInfo } from '../../../shared/ammo'
import type { PartInfo } from '../../../shared/parts'
import type {
  NewShootingLogInputInfo,
  ShootingLogInfo
} from '../../../shared/shooting-logs'
import type { CompleteSystemInfo } from '../../../shared/systems'
import {
  PLATFORM_CORE_LABELS,
  PLATFORM_LABELS,
  PLATFORMS,
  type Platform
} from '../../../shared/platforms'
import { systemHasDueMaintenance } from '../../../shared/system-maintenance'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/icons/Icon'
import { LogSessionModal } from '../components/LogSessionModal'
import { MaintenanceDueModal } from '../components/MaintenanceDueModal'
import { PageFeedback } from '../components/PageFeedback'
import { PageHeader } from '../components/PageHeader'
import { SystemFormModal } from '../components/SystemFormModal'
import { useToast } from '../components/toast-context'
import {
  formatCurrency,
  maintenanceLabel,
  maintenancePercent,
  partPrimaryTitle
} from '../lib/format'
import {
  buildsFiltersEqual,
  DEFAULT_BUILDS_FILTERS,
  loadBuildsFilterDefaults,
  saveBuildsFilterDefaults,
  type BuildsFilterDefaults
} from '../lib/view-filter-defaults'

type BuildsPageProps = {
  trackValue: boolean
  trackedPlatforms?: Platform[]
  onNavigateInventory?: () => void
}

export function BuildsPage({
  trackValue,
  trackedPlatforms,
  onNavigateInventory
}: BuildsPageProps): React.JSX.Element {
  const toast = useToast()
  const [systems, setSystems] = useState<CompleteSystemInfo[]>([])
  const [parts, setParts] = useState<PartInfo[]>([])
  const [ammo, setAmmo] = useState<AmmoInventoryInfo[]>([])
  const [logs, setLogs] = useState<ShootingLogInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<CompleteSystemInfo | null>(null)
  const [search, setSearch] = useState('')
  const [savedDefaults, setSavedDefaults] = useState<BuildsFilterDefaults>(() =>
    loadBuildsFilterDefaults()
  )
  const [platformFilter, setPlatformFilter] = useState<Platform | 'All'>(
    () => loadBuildsFilterDefaults().platform
  )
  const [logModalOpen, setLogModalOpen] = useState(false)
  const [logSystemId, setLogSystemId] = useState<string | null>(null)
  const [maintenanceSystemId, setMaintenanceSystemId] = useState<string | null>(null)

  const filtersAreDefault = buildsFiltersEqual({ platform: platformFilter }, savedDefaults)

  const availablePlatforms = useMemo(
    () =>
      trackedPlatforms && trackedPlatforms.length > 0
        ? PLATFORMS.filter((p) => trackedPlatforms.includes(p))
        : [...PLATFORMS],
    [trackedPlatforms]
  )

  // Reset a platform filter that is no longer tracked (adjusted during render, not in an effect).
  if (platformFilter !== 'All' && !availablePlatforms.includes(platformFilter)) {
    setPlatformFilter('All')
  }

  const partsById = useMemo(() => {
    const map = new Map<string, PartInfo>()
    for (const part of parts) map.set(part.id, part)
    return map
  }, [parts])

  const visibleSystems = useMemo(() => {
    const allowed = new Set(availablePlatforms)
    const q = search.trim().toLowerCase()
    return systems.filter((system) => {
      if (!allowed.has(system.platform)) return false
      if (platformFilter !== 'All' && system.platform !== platformFilter) return false
      if (!q) return true
      const barrel = partsById.get(system.barrelId)
      const caliber =
        system.buildType === 'factory' ? system.factoryCartridge : barrel?.caliber
      const hay = [
        system.name,
        PLATFORM_LABELS[system.platform],
        system.buildType,
        caliber,
        partsById.get(system.actionId)?.manufacturer,
        barrel?.name,
        barrel?.manufacturer
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [systems, availablePlatforms, platformFilter, search, partsById])

  const load = useCallback(async () => {
    setError(null)
    try {
      const [nextSystems, nextParts, nextAmmo, nextLogs] = await Promise.all([
        window.api.listSystems(),
        window.api.listParts(),
        window.api.listAmmo(),
        window.api.listLogs()
      ])
      setSystems(nextSystems)
      setParts(nextParts)
      setAmmo(nextAmmo)
      setLogs(nextLogs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load builds')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      window.api.listSystems(),
      window.api.listParts(),
      window.api.listAmmo(),
      window.api.listLogs()
    ])
      .then(([nextSystems, nextParts, nextAmmo, nextLogs]) => {
        if (!cancelled) {
          setSystems(nextSystems)
          setParts(nextParts)
          setAmmo(nextAmmo)
          setLogs(nextLogs)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load builds')
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  function openCreate(): void {
    setEditing(null)
    setModalOpen(true)
  }

  function openLogSession(systemId: string): void {
    setLogSystemId(systemId)
    setLogModalOpen(true)
  }

  async function handleCreateCustom(
    input: Parameters<typeof window.api.createCustomSystem>[0]
  ): Promise<void> {
    await window.api.createCustomSystem(input)
    toast.success('Build created. Log a session from the card when you shoot.')
    await load()
  }

  async function handleCreateFactory(
    input: Parameters<typeof window.api.createFactorySystem>[0]
  ): Promise<void> {
    await window.api.createFactorySystem(input)
    toast.success('Factory firearm created.')
    await load()
  }

  async function handleUpdate(
    id: string,
    patch: Parameters<typeof window.api.updateSystem>[1]
  ): Promise<void> {
    await window.api.updateSystem(id, patch)
    toast.success('Build updated.')
    await load()
  }

  async function handleDelete(system: CompleteSystemInfo): Promise<void> {
    let logCount = 0
    try {
      logCount = logs.filter((log) => log.systemId === system.id).length
    } catch {
      // Confirm without count if logs can't be loaded.
    }
    const logNote =
      logCount > 0
        ? ` ${logCount} session log${logCount === 1 ? '' : 's'} stay on the barrel(s); round counts are unchanged.`
        : ''
    if (
      !window.confirm(
        `Delete build “${system.name}”? Assigned parts return to In Stock.${logNote}`
      )
    ) {
      return
    }
    try {
      const result = await window.api.deleteSystem(system.id)
      toast.success(
        result.retainedLogCount > 0
          ? `Build deleted. Parts returned to In Stock; ${result.retainedLogCount} log${result.retainedLogCount === 1 ? '' : 's'} kept.`
          : 'Build deleted. Parts returned to In Stock.'
      )
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  async function handleLogSave(input: NewShootingLogInputInfo): Promise<void> {
    await window.api.addLog(input)
    toast.success('Session logged.')
    await load()
    const system = systems.find((row) => row.id === input.systemId)
    if (system && systemHasDueMaintenance(system, partsById)) {
      setMaintenanceSystemId(system.id)
    }
  }

  async function handleMaintenanceReset(partId: string): Promise<void> {
    try {
      await window.api.resetPartMaintenance(partId)
      toast.success('Maintenance marked — counter reset.')
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Maintenance reset failed')
    }
  }

  const emptyBecauseFilter = !loading && systems.length > 0 && visibleSystems.length === 0
  const trulyEmpty = !loading && systems.length === 0
  const hasParts = parts.length > 0

  return (
    <div className="page">
      <PageHeader
        title="Complete Builds"
        description="Assemble Bolt-Action, AR-Pattern, Or Pistol Systems From Compatible Inventory."
        actions={
          <button type="button" className="btn-primary btn-with-icon" onClick={openCreate}>
            <Icon name="add" size={16} />
            New Build
          </button>
        }
      />

      {!loading && systems.length > 0 ? (
        <div className="toolbar">
          <input
            className="search-input"
            placeholder="Search builds…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search builds"
          />
          <div className="chip-row" role="group" aria-label="Platform filter">
            {(['All', ...availablePlatforms] as const).map((platform) => (
              <button
                key={platform}
                type="button"
                className={`chip${platformFilter === platform ? ' active' : ''}`}
                onClick={() => setPlatformFilter(platform)}
              >
                {platform === 'All' ? 'All Platforms' : PLATFORM_LABELS[platform]}
              </button>
            ))}
          </div>
          <label className="toggle-row filter-default-toggle">
            <input
              type="checkbox"
              checked={filtersAreDefault}
              onChange={(e) => {
                if (e.target.checked) {
                  const next = { platform: platformFilter }
                  saveBuildsFilterDefaults(next)
                  setSavedDefaults(next)
                  toast.success('Build filters saved as default.')
                } else {
                  saveBuildsFilterDefaults(DEFAULT_BUILDS_FILTERS)
                  setSavedDefaults(DEFAULT_BUILDS_FILTERS)
                  toast.success('Build default filters cleared.')
                }
              }}
            />
            <span>Remember these filters as default</span>
          </label>
        </div>
      ) : null}

      <PageFeedback
        loading={loading}
        loadingLabel="Loading builds…"
        error={error}
        onRetry={() => void load()}
      />

      {trulyEmpty ? (
        <EmptyState
          icon="builds"
          title={hasParts ? 'Parts ready — assemble a build' : 'Start with inventory'}
          description={
            hasParts
              ? 'You have parts in stock. Create a complete build so you can log sessions against it.'
              : 'Add a Frame, Action, or Barrel in Inventory first, then come back to assemble a build and log your first session.'
          }
          actionLabel={hasParts ? 'Add your first complete build' : 'Go to Inventory'}
          onAction={
            hasParts
              ? openCreate
              : () => {
                  if (onNavigateInventory) onNavigateInventory()
                  else openCreate()
                }
          }
        />
      ) : null}

      {emptyBecauseFilter ? (
        <EmptyState
          icon="filter"
          actionIcon="filter"
          title="No builds match this search"
          description="Clear the search box to see every complete firearm."
          actionLabel="Clear search"
          onAction={() => setSearch('')}
        />
      ) : null}

      {!loading && visibleSystems.length > 0 ? (
        <div className="build-card-grid">
          {visibleSystems.map((system) => {
            const labels = PLATFORM_CORE_LABELS[system.platform]
            const barrel = partsById.get(system.barrelId)
            const action = partsById.get(system.actionId)
            const chassis = partsById.get(system.chassisId)
            const optic = system.opticId ? partsById.get(system.opticId) : undefined
            const muzzle = system.suppressorId ? partsById.get(system.suppressorId) : undefined
            const laser = system.laserIrId ? partsById.get(system.laserIrId) : undefined
            const light = system.lightId ? partsById.get(system.lightId) : undefined
            const caliber =
              system.buildType === 'factory' ? system.factoryCartridge : barrel?.caliber
            const maint = barrel ? maintenancePercent(barrel) : null
            const maintText = barrel ? maintenanceLabel(barrel) : null
            const valueParts = [
              action,
              barrel,
              chassis,
              optic,
              muzzle,
              laser,
              light,
              ...system.miscPartIds.map((id) => partsById.get(id))
            ].filter(Boolean) as PartInfo[]
            const totalValue = valueParts.reduce((sum, part) => sum + part.value, 0)

            return (
              <article key={system.id} className="build-card">
                <div
                  className={`build-card-media${system.imageUrl ? '' : ' build-card-media-empty'}`}
                  aria-hidden="true"
                >
                  {system.imageUrl ? (
                    <img
                      src={system.imageUrl}
                      alt=""
                      style={
                        system.imageScale && system.imageScale !== 1
                          ? { transform: `scale(${system.imageScale})` }
                          : undefined
                      }
                    />
                  ) : null}
                </div>

                <div className="build-card-body">
                  <header className="build-card-header">
                    <div>
                      <h3 className="build-card-title">{system.name}</h3>
                      <p className="build-card-sub muted">
                        Total Rounds: {(system.totalRounds ?? 0).toLocaleString()}
                      </p>
                      <p className="build-card-sub muted">{caliber ?? 'No Cartridge Set'}</p>
                    </div>
                    <div className="build-card-badges">
                      <span className="type-pill">{PLATFORM_LABELS[system.platform]}</span>
                      <span className="type-pill">
                        {system.buildType === 'factory' ? 'Factory' : 'Custom'}
                      </span>
                    </div>
                  </header>

                  <dl className="build-card-details">
                    {action ? (
                      <div>
                        <dt>{labels.primary}</dt>
                        <dd>{partPrimaryTitle(action)}</dd>
                      </div>
                    ) : null}
                    {barrel && system.platform !== 'pistol' ? (
                      <div>
                        <dt>{labels.barrel}</dt>
                        <dd>{partPrimaryTitle(barrel)}</dd>
                      </div>
                    ) : null}
                    {chassis && system.platform !== 'pistol' ? (
                      <div>
                        <dt>{labels.furniture}</dt>
                        <dd>{partPrimaryTitle(chassis)}</dd>
                      </div>
                    ) : null}
                    {optic ? (
                      <div>
                        <dt>Optic</dt>
                        <dd>{partPrimaryTitle(optic)}</dd>
                      </div>
                    ) : null}
                    {laser ? (
                      <div>
                        <dt>Laser/IR</dt>
                        <dd>{partPrimaryTitle(laser)}</dd>
                      </div>
                    ) : null}
                    {light ? (
                      <div>
                        <dt>Light</dt>
                        <dd>{partPrimaryTitle(light)}</dd>
                      </div>
                    ) : null}
                    {muzzle ? (
                      <div>
                        <dt>Muzzle</dt>
                        <dd>{partPrimaryTitle(muzzle)}</dd>
                      </div>
                    ) : null}
                    {system.miscPartIds.length > 0 ? (
                      <div>
                        <dt>Accessories</dt>
                        <dd>{system.miscPartIds.length}</dd>
                      </div>
                    ) : null}
                  </dl>

                  <div className="build-card-meta">
                    <span>Total Rounds: {(system.totalRounds ?? 0).toLocaleString()}</span>
                    <span>Barrel Rounds: {barrel?.totalRoundCount ?? 0}</span>
                    <span>
                      Maintenance:{' '}
                      {maintText != null && maint != null ? `${maintText} (${maint}%)` : '—'}
                    </span>
                    {trackValue ? <span>Value: {formatCurrency(totalValue)}</span> : null}
                  </div>

                  <footer className="build-card-actions">
                    <button
                      type="button"
                      className="btn-primary btn-sm btn-with-icon"
                      onClick={() => openLogSession(system.id)}
                    >
                      <Icon name="add" size={14} />
                      Log Session
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => setMaintenanceSystemId(system.id)}
                    >
                      Mark maintenance
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => {
                        setEditing(system)
                        setModalOpen(true)
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => void handleDelete(system)}
                    >
                      Delete
                    </button>
                  </footer>
                </div>
              </article>
            )
          })}
        </div>
      ) : null}

      {modalOpen ? (
        <SystemFormModal
          parts={parts}
          trackValue={trackValue}
          allowedPlatforms={availablePlatforms}
          initial={editing}
          onClose={() => {
            setModalOpen(false)
            setEditing(null)
          }}
          onCreateCustom={handleCreateCustom}
          onCreateFactory={handleCreateFactory}
          onUpdate={handleUpdate}
          onPartsChanged={() => {
            void window.api.listParts().then(setParts)
          }}
        />
      ) : null}

      {logModalOpen ? (
        <LogSessionModal
          systems={systems}
          parts={parts}
          ammo={ammo}
          logs={logs}
          defaultSystemId={logSystemId}
          onClose={() => {
            setLogModalOpen(false)
            setLogSystemId(null)
          }}
          onSave={handleLogSave}
          onAmmoChanged={() => {
            void window.api.listAmmo().then(setAmmo)
          }}
          onNavigateInventory={onNavigateInventory}
        />
      ) : null}

      {maintenanceSystemId && systems.find((s) => s.id === maintenanceSystemId) ? (
        <MaintenanceDueModal
          system={systems.find((s) => s.id === maintenanceSystemId)!}
          parts={parts}
          onClose={() => setMaintenanceSystemId(null)}
          onReset={handleMaintenanceReset}
        />
      ) : null}
    </div>
  )
}

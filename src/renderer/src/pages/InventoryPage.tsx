import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AppMode } from '../../../shared/app-mode'
import type { AmmoInventoryInfo } from '../../../shared/ammo'
import type { PartInfo, PartInput, PartStatus, PartType } from '../../../shared/parts'
import { PART_STATUSES, isWearStatusTracked, partTypeLabel } from '../../../shared/parts'
import {
  PLATFORMS,
  PLATFORM_LABELS,
  PLATFORM_PART_TYPES,
  type Platform
} from '../../../shared/platforms'
import type { NewShootingLogInputInfo, ShootingLogInfo } from '../../../shared/shooting-logs'
import type { CompleteSystemInfo } from '../../../shared/systems'
import {
  isSimpleFirearmPartType,
  isSimpleInventoryPartType,
  isStubFurniturePart,
  isWearPartType,
  simpleFirearmLabel
} from '../../../shared/wear'
import { ColumnVisibilityMenu } from '../components/ColumnVisibilityMenu'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/icons/Icon'
import { LogSessionModal } from '../components/LogSessionModal'
import { PageFeedback } from '../components/PageFeedback'
import { PageHeader } from '../components/PageHeader'
import { PartFormModal } from '../components/PartFormModal'
import { StatusBadge } from '../components/StatusBadge'
import { useToast } from '../components/toast-context'
import {
  isMaintenanceTracked,
  maintenanceLabel,
  maintenancePercent,
  maintenanceTone,
  partPrimaryTitle,
  typeFilterLabel
} from '../lib/format'
import {
  DEFAULT_INVENTORY_COLUMNS,
  INVENTORY_COLUMN_IDS,
  INVENTORY_COLUMN_LABELS,
  loadInventoryVisibleColumns,
  saveInventoryVisibleColumns,
  type InventoryColumnId
} from '../lib/view-column-prefs'
import {
  DEFAULT_INVENTORY_FILTERS,
  inventoryFiltersEqual,
  loadInventoryFilterDefaults,
  saveInventoryFilterDefaults,
  type InventoryFilterDefaults
} from '../lib/view-filter-defaults'

/** Always-visible category chips (plus All). Remaining types live under +. */
const PRIMARY_TYPE_CHIPS: PartType[] = ['Action', 'Barrel', 'Chassis', 'Pistol', 'Optic', 'Misc']
const SIMPLE_PRIMARY_TYPE_CHIPS: PartType[] = ['Barrel', 'Action', 'Pistol', 'Lower']

type InventoryPageProps = {
  trackValue: boolean
  trackedPlatforms?: Platform[]
  appMode?: AppMode
  onLogged?: () => void
}

function currentInventoryFilters(
  platform: Platform | 'All',
  type: PartType | 'All',
  statuses: PartStatus[]
): InventoryFilterDefaults {
  return { platform, type, statuses }
}

export function InventoryPage({
  trackValue,
  trackedPlatforms,
  appMode = 'advanced',
  onLogged
}: InventoryPageProps): React.JSX.Element {
  const toast = useToast()
  const simpleMode = appMode === 'simple'
  const [parts, setParts] = useState<PartInfo[]>([])
  const [systems, setSystems] = useState<CompleteSystemInfo[]>([])
  const [ammo, setAmmo] = useState<AmmoInventoryInfo[]>([])
  const [logs, setLogs] = useState<ShootingLogInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [savedDefaults, setSavedDefaults] = useState<InventoryFilterDefaults>(() =>
    loadInventoryFilterDefaults()
  )
  const [platformFilter, setPlatformFilter] = useState<Platform | 'All'>(
    () => loadInventoryFilterDefaults().platform
  )
  const [typeFilter, setTypeFilter] = useState<PartType | 'All'>(
    () => loadInventoryFilterDefaults().type
  )
  const [statuses, setStatuses] = useState<PartStatus[]>(
    () => loadInventoryFilterDefaults().statuses
  )
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<PartInfo | null>(null)
  const [typeMenuOpen, setTypeMenuOpen] = useState(false)
  const [visibleColumns, setVisibleColumns] = useState<InventoryColumnId[]>(() =>
    loadInventoryVisibleColumns()
  )
  const [pendingPistolBuild, setPendingPistolBuild] = useState<PartInfo | null>(null)
  const [pistolBuildBusy, setPistolBuildBusy] = useState(false)
  const [logPartId, setLogPartId] = useState<string | null>(null)
  const [promoteBusyId, setPromoteBusyId] = useState<string | null>(null)
  const columnVisible = useMemo(
    () => new Set<InventoryColumnId>(visibleColumns),
    [visibleColumns]
  )

  const filtersAreDefault = inventoryFiltersEqual(
    currentInventoryFilters(platformFilter, typeFilter, statuses),
    savedDefaults
  )

  const availablePlatforms = useMemo(
    () =>
      trackedPlatforms && trackedPlatforms.length > 0
        ? PLATFORMS.filter((p) => trackedPlatforms.includes(p))
        : [...PLATFORMS],
    [trackedPlatforms]
  )

  const categoryOptions = useMemo(() => {
    if (platformFilter === 'All') {
      const seen = new Set<PartType>()
      const types: PartType[] = []
      for (const platform of availablePlatforms) {
        for (const type of PLATFORM_PART_TYPES[platform]) {
          if (simpleMode && !isSimpleInventoryPartType(type)) continue
          if (!seen.has(type)) {
            seen.add(type)
            types.push(type)
          }
        }
      }
      return types
    }
    return PLATFORM_PART_TYPES[platformFilter].filter(
      (type) => !simpleMode || isSimpleInventoryPartType(type)
    )
  }, [platformFilter, availablePlatforms, simpleMode])

  const primaryChipSource = simpleMode ? SIMPLE_PRIMARY_TYPE_CHIPS : PRIMARY_TYPE_CHIPS
  const primaryTypeChips = useMemo(
    () => primaryChipSource.filter((t) => categoryOptions.includes(t)),
    [categoryOptions, primaryChipSource]
  )
  const extraTypeChips = useMemo(
    () => categoryOptions.filter((t) => !primaryChipSource.includes(t)),
    [categoryOptions, primaryChipSource]
  )

  const load = useCallback(async () => {
    setError(null)
    try {
      const [rows, nextSystems, nextAmmo, nextLogs] = await Promise.all([
        window.api.listParts(),
        window.api.listSystems(),
        window.api.listAmmo().catch(() => []),
        window.api.listLogs().catch(() => [])
      ])
      setParts(rows)
      setSystems(nextSystems)
      setAmmo(nextAmmo)
      setLogs(nextLogs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load parts')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; load() owns the loading/error state
    void load()
  }, [load])

  // Reset a type filter that is no longer offered (adjusted during render, not in an effect).
  if (typeFilter !== 'All' && !categoryOptions.includes(typeFilter)) {
    setTypeFilter('All')
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const platformSet = new Set(availablePlatforms)
    return parts.filter((part) => {
      // Promote/stub furniture is build scaffolding — keep it out of inventory lists.
      if (isStubFurniturePart(part)) return false
      if (simpleMode && !isSimpleInventoryPartType(part.type)) return false
      if (!part.platforms.some((p) => platformSet.has(p))) return false
      if (platformFilter !== 'All' && !part.platforms.includes(platformFilter)) return false
      if (typeFilter !== 'All' && part.type !== typeFilter) return false
      // Wear status filter applies only to barrels/triggers; sold items of any type respect Sold chip.
      if (part.status === 'Sold') {
        if (!statuses.includes('Sold')) return false
      } else if (isWearStatusTracked(part.type) && !statuses.includes(part.status)) {
        return false
      }
      if (!q) return true
      const hay = [
        part.name,
        part.manufacturer,
        part.model,
        part.caliber,
        part.serialNumber,
        part.soldToNote,
        simpleFirearmLabel(part.type)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [parts, search, platformFilter, typeFilter, statuses, availablePlatforms, simpleMode])

  const promotedPartIds = useMemo(() => {
    const ids = new Set<string>()
    for (const system of systems) ids.add(system.actionId)
    return ids
  }, [systems])


  function toggleStatus(status: PartStatus): void {
    setStatuses((prev) => {
      if (prev.includes(status)) {
        if (prev.length === 1) return prev
        return prev.filter((s) => s !== status)
      }
      return [...prev, status]
    })
  }

  function openCreate(): void {
    setEditing(null)
    setModalOpen(true)
  }

  async function handleSave(input: PartInput): Promise<void> {
    if (editing) {
      await window.api.updatePart(editing.id, input)
      toast.success('Part updated.')
      await load()
      return
    }

    const created = await window.api.createPart(input)
    toast.success(simpleMode ? 'Item added.' : 'Part added.')
    await load()

    if (simpleMode) {
      // Simple firearms stay as inventory rows; log against the wear item directly.
      return
    }

    if (created.type === 'Pistol' && created.platforms.includes('pistol')) {
      setPendingPistolBuild(created)
    }
  }

  async function handlePromote(part: PartInfo): Promise<void> {
    setPromoteBusyId(part.id)
    try {
      await window.api.promotePartToBuild(part.id)
      toast.success('Promoted to a build — wear history kept on the wear items.')
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not promote to build')
    } finally {
      setPromoteBusyId(null)
    }
  }

  async function handleLogSave(input: NewShootingLogInputInfo): Promise<void> {
    await window.api.addLog(input)
    toast.success('Session logged.')
    setLogPartId(null)
    await load()
    onLogged?.()
  }

  function typeLabelForRow(type: PartType): string {
    if (simpleMode) {
      return simpleFirearmLabel(type) ?? partTypeLabel(type)
    }
    return partTypeLabel(type)
  }

  function typeChipLabel(type: PartType): string {
    if (simpleMode) {
      return simpleFirearmLabel(type) ?? typeFilterLabel(type)
    }
    return typeFilterLabel(type)
  }

  async function createPistolAsBuild(part: PartInfo): Promise<void> {
    setPistolBuildBusy(true)
    try {
      const name =
        [part.manufacturer, part.model].filter(Boolean).join(' ').trim() ||
        partPrimaryTitle(part) ||
        'Pistol'
      await window.api.createCustomSystem({
        name,
        platform: 'pistol',
        actionId: part.id,
        barrelId: part.id,
        chassisId: part.id
      })
      toast.success('Pistol build created — you can log rounds against it.')
      setPendingPistolBuild(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create build')
    } finally {
      setPistolBuildBusy(false)
    }
  }

  async function handleDelete(part: PartInfo): Promise<void> {
    if (
      !window.confirm(
        `Delete ${partPrimaryTitle(part)}? Session logs that used this part stay on file.`
      )
    ) {
      return
    }
    try {
      await window.api.deletePart(part.id)
      const snapshot = part
      toast.success('Part deleted.', {
        action: {
          label: 'Undo',
          onClick: () => {
            void (async () => {
              try {
                await window.api.createPart({
                  id: snapshot.id,
                  type: snapshot.type,
                  manufacturer: snapshot.manufacturer,
                  model: snapshot.model,
                  name: snapshot.name,
                  caliber: snapshot.caliber,
                  gunsmith: snapshot.gunsmith,
                  serialNumber: snapshot.serialNumber,
                  platforms: snapshot.platforms,
                  totalRoundCount: snapshot.totalRoundCount,
                  roundsAfterCleaning: snapshot.roundsAfterCleaning,
                  maintenanceInterval: snapshot.maintenanceInterval,
                  twistRate: snapshot.twistRate,
                  barrelLife: snapshot.barrelLife,
                  muzzleType: snapshot.muzzleType,
                  value: snapshot.value,
                  notes: snapshot.notes,
                  status: snapshot.status,
                  soldToNote: snapshot.soldToNote
                })
                toast.success('Part restored.')
                await load()
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Undo failed')
              }
            })()
          }
        }
      })
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  async function handleReset(part: PartInfo): Promise<void> {
    try {
      await window.api.resetPartMaintenance(part.id)
      toast.success('Maintenance performed — counter reset.')
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Maintenance reset failed')
    }
  }

  return (
    <div className="page">
      <PageHeader
        title={simpleMode ? 'Inventory' : 'Parts Inventory'}
        description={
          simpleMode
            ? 'Barrels, rifles, pistols, and ARs. Log rounds and mark maintenance from any row — Builds stay hidden until Advanced.'
            : 'Track Components By Platform And Category. Wear Status Applies To Barrels And Triggers.'
        }
        actions={
          <button type="button" className="btn-primary btn-with-icon" onClick={openCreate}>
            <Icon name="add" size={16} />
            {simpleMode ? 'Add Item' : 'Add Part'}
          </button>
        }
      />

      <div className="toolbar">
        <input
          className="search-input"
          placeholder="Search Parts By Manufacturer, Model, Or Cartridge…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search Parts"
        />
        <div className="chip-row" role="group" aria-label="Platform Filter">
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
        <div className="chip-row" role="group" aria-label="Category Filter">
          <button
            type="button"
            className={`chip${typeFilter === 'All' ? ' active' : ''}`}
            onClick={() => setTypeFilter('All')}
          >
            All
          </button>
          {primaryTypeChips.map((type) => (
            <button
              key={type}
              type="button"
              className={`chip${typeFilter === type ? ' active' : ''}`}
              onClick={() => setTypeFilter(type)}
            >
              {typeChipLabel(type)}
            </button>
          ))}
          {extraTypeChips.length > 0 ? (
            <div className="type-chip-more">
              <button
                type="button"
                className={`chip${extraTypeChips.includes(typeFilter as PartType) ? ' active' : ''}`}
                aria-expanded={typeMenuOpen}
                aria-haspopup="menu"
                onClick={() => setTypeMenuOpen((open) => !open)}
              >
                +
              </button>
              {typeMenuOpen ? (
                <div className="type-chip-menu" role="menu">
                  {extraTypeChips.map((type) => (
                    <button
                      key={type}
                      type="button"
                      role="menuitem"
                      className={`chip${typeFilter === type ? ' active' : ''}`}
                      onClick={() => {
                        setTypeFilter(type)
                        setTypeMenuOpen(false)
                      }}
                    >
                      {typeChipLabel(type)}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="chip-row" role="group" aria-label="Wear Status Filter">
          {PART_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              className={`chip${statuses.includes(status) ? ' active' : ''}`}
              onClick={() => toggleStatus(status)}
              title="Filters Barrels And Triggers; Sold Also Hides Sold Items Of Any Type"
            >
              {status}
            </button>
          ))}
        </div>
        <div className="toolbar-secondary-row">
          <label className="toggle-row filter-default-toggle">
            <input
              type="checkbox"
              checked={filtersAreDefault}
              onChange={(e) => {
                if (e.target.checked) {
                  const next = currentInventoryFilters(platformFilter, typeFilter, statuses)
                  saveInventoryFilterDefaults(next)
                  setSavedDefaults(next)
                  toast.success('Inventory filters saved as default.')
                } else {
                  saveInventoryFilterDefaults(DEFAULT_INVENTORY_FILTERS)
                  setSavedDefaults(DEFAULT_INVENTORY_FILTERS)
                  toast.success('Inventory default filters cleared.')
                }
              }}
            />
            <span>Remember these filters as default</span>
          </label>
          <ColumnVisibilityMenu
            label="Columns"
            options={INVENTORY_COLUMN_IDS.map((id) => ({
              id,
              label: INVENTORY_COLUMN_LABELS[id]
            }))}
            visible={visibleColumns}
            onChange={(next) => {
              setVisibleColumns(next)
              saveInventoryVisibleColumns(next)
            }}
            onReset={() => {
              setVisibleColumns([...DEFAULT_INVENTORY_COLUMNS])
              saveInventoryVisibleColumns([...DEFAULT_INVENTORY_COLUMNS])
              toast.success('Inventory columns reset.')
            }}
          />
        </div>
      </div>

      <PageFeedback
        loading={loading}
        loadingLabel="Loading inventory…"
        error={error}
        onRetry={() => void load()}
      />

      {!loading && parts.length === 0 ? (
        <EmptyState
          icon="inventory"
          title="Your armory is empty"
          description={
            simpleMode
              ? 'Add a barrel, rifle, pistol, or AR — then log rounds against it.'
              : 'Start with a Frame, Action, or Barrel — then assemble a build and log your first session.'
          }
          actionLabel={simpleMode ? 'Add your first item' : 'Add your first part'}
          onAction={openCreate}
        />
      ) : null}

      {!loading && parts.length > 0 && filtered.length === 0 ? (
        <EmptyState
          icon="filter"
          actionIcon="filter"
          title="No parts match the current filters"
          description="Clear search, platform, and status filters to see your full inventory."
          actionLabel="Clear filters"
          onAction={() => {
            setSearch('')
            setPlatformFilter('All')
            setTypeFilter('All')
            setStatuses([...DEFAULT_INVENTORY_FILTERS.statuses])
          }}
        />
      ) : null}

      {!loading && filtered.length > 0 ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {columnVisible.has('type') ? <th>Type</th> : null}
                {columnVisible.has('part') ? <th>Part</th> : null}
                {columnVisible.has('rounds') ? <th>Rounds</th> : null}
                {columnVisible.has('maintenance') ? <th>Maintenance</th> : null}
                {columnVisible.has('status') ? <th>Status</th> : null}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((part) => {
                const percent = maintenancePercent(part)
                const tracksUse = isWearPartType(part.type) || isMaintenanceTracked(part.type)
                const canLog = isWearPartType(part.type)
                const canPromote =
                  !simpleMode &&
                  isSimpleFirearmPartType(part.type) &&
                  !promotedPartIds.has(part.id)
                return (
                  <tr
                    key={part.id}
                    onClick={() => {
                      setEditing(part)
                      setModalOpen(true)
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {columnVisible.has('type') ? (
                      <td>
                        <span className="type-pill">{typeLabelForRow(part.type)}</span>
                      </td>
                    ) : null}
                    {columnVisible.has('part') ? (
                      <td>
                        <div className="cell-title">{partPrimaryTitle(part)}</div>
                        {part.type === 'Pistol' || part.type === 'Frame' || part.type === 'Barrel'
                          ? part.caliber
                            ? (
                                <div className="cell-sub">{part.caliber}</div>
                              )
                            : null
                          : null}
                        {part.serialNumber ? (
                          <div className="cell-sub">S/N {part.serialNumber}</div>
                        ) : null}
                      </td>
                    ) : null}
                    {columnVisible.has('rounds') ? (
                      <td className="rounds-cell">
                        {tracksUse ? (
                          <span className="rounds-badge">
                            {part.totalRoundCount.toLocaleString()}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    ) : null}
                    {columnVisible.has('maintenance') ? (
                      <td>
                        {percent != null ? (
                          <div className="maint-cell">
                            <div
                              className={`progress-track tone-${maintenanceTone(percent)}`}
                              title={`${maintenanceLabel(part)} · ${percent}%`}
                            >
                              <div
                                className="progress-fill"
                                style={{ width: `${Math.min(percent, 100)}%` }}
                              />
                            </div>
                            <span className="muted">
                              {maintenanceLabel(part)} · {percent}%
                            </span>
                          </div>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    ) : null}
                    {columnVisible.has('status') ? (
                      <td>
                        {isWearStatusTracked(part.type) || part.status === 'Sold' ? (
                          <StatusBadge status={part.status} />
                        ) : (
                          <span className="muted">{part.status}</span>
                        )}
                      </td>
                    ) : null}
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="row-actions">
                        {canLog ? (
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => setLogPartId(part.id)}
                          >
                            Log
                          </button>
                        ) : null}
                        {isMaintenanceTracked(part.type) || isWearPartType(part.type) ? (
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => void handleReset(part)}
                          >
                            Mark maintenance
                          </button>
                        ) : null}
                        {canPromote ? (
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            disabled={promoteBusyId === part.id}
                            onClick={() => void handlePromote(part)}
                          >
                            {promoteBusyId === part.id ? 'Promoting…' : 'Promote to build'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={() => void handleDelete(part)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {pendingPistolBuild ? (
        <div className="inventory-pistol-prompt" role="dialog" aria-label="Create pistol build">
          <div className="inventory-pistol-prompt-card">
            <h3>Shoot without accessories?</h3>
            <p>
              Many pistol shooters don’t add optics or lights. Create{' '}
              <strong>{partPrimaryTitle(pendingPistolBuild)}</strong> as a build now so you can log
              rounds against it?
            </p>
            <div className="row-actions">
              <button
                type="button"
                className="btn-ghost"
                disabled={pistolBuildBusy}
                onClick={() => setPendingPistolBuild(null)}
              >
                Not now
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={pistolBuildBusy}
                onClick={() => void createPistolAsBuild(pendingPistolBuild)}
              >
                {pistolBuildBusy ? 'Creating…' : 'Create as build'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modalOpen ? (
        <PartFormModal
          trackValue={trackValue}
          initial={editing}
          defaultPlatforms={
            platformFilter === 'All' ? availablePlatforms : [platformFilter]
          }
          lockPlatforms={
            availablePlatforms.length < PLATFORMS.length ? availablePlatforms : undefined
          }
          appMode={appMode}
          barrelOptions={parts.filter((part) => part.type === 'Barrel')}
          onClose={() => {
            setModalOpen(false)
            setEditing(null)
          }}
          onSave={handleSave}
        />
      ) : null}

      {logPartId ? (
        <LogSessionModal
          systems={systems}
          parts={parts}
          ammo={ammo}
          logs={logs}
          preferWearItems
          defaultWearPartId={logPartId}
          onClose={() => setLogPartId(null)}
          onSave={handleLogSave}
          onAmmoChanged={() => void load()}
        />
      ) : null}
    </div>
  )
}

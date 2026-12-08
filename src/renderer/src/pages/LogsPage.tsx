import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AmmoInventoryInfo } from '../../../shared/ammo'
import type { LoadDevelopmentInfo } from '../../../shared/loads'
import type { PartInfo } from '../../../shared/parts'
import type { ProfileInfo } from '../../../shared/profile'
import type {
  LogsTimeRange,
  NewShootingLogInputInfo,
  SessionType,
  ShootingLogInfo
} from '../../../shared/shooting-logs'
import { formatPercentOfWinner, formatPlacement } from '../../../shared/shooting-logs'
import type { CompleteSystemInfo } from '../../../shared/systems'
import { systemHasDueMaintenance } from '../../../shared/system-maintenance'
import { AarPromptModal } from '../components/AarPromptModal'
import { ColumnVisibilityMenu } from '../components/ColumnVisibilityMenu'
import { EmptyState } from '../components/EmptyState'
import { Icon } from '../components/icons/Icon'
import { LogSessionModal } from '../components/LogSessionModal'
import { MaintenanceDueModal } from '../components/MaintenanceDueModal'
import { PageFeedback } from '../components/PageFeedback'
import { PageHeader } from '../components/PageHeader'
import { useToast } from '../components/toast-context'
import { partPrimaryTitle } from '../lib/format'
import {
  DEFAULT_LOGS_COLUMNS,
  LOGS_COLUMN_IDS,
  LOGS_COLUMN_LABELS,
  loadLogsVisibleColumns,
  saveLogsVisibleColumns,
  type LogsColumnId
} from '../lib/view-column-prefs'

type LogsPageProps = {
  onNavigateBuilds?: () => void
  profile?: ProfileInfo | null
  onOpenAar?: (aarId: string) => void
  onLogged?: () => void
}

function daysAgoIso(days: number): string {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatLogDate(iso: string): string {
  const date = new Date(`${iso.slice(0, 10)}T12:00:00`)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

function cartridgeLabel(log: ShootingLogInfo, ammoById: Map<string, AmmoInventoryInfo>): string {
  if (log.cartridge?.trim()) return log.cartridge
  if (log.ammoId) {
    const ammo = ammoById.get(log.ammoId)
    if (ammo?.name) return ammo.name
  }
  return 'Manual entry'
}

export function LogsPage({
  onNavigateBuilds,
  profile = null,
  onOpenAar,
  onLogged
}: LogsPageProps = {}): React.JSX.Element {
  const toast = useToast()
  const [logs, setLogs] = useState<ShootingLogInfo[]>([])
  const [systems, setSystems] = useState<CompleteSystemInfo[]>([])
  const [parts, setParts] = useState<PartInfo[]>([])
  const [ammo, setAmmo] = useState<AmmoInventoryInfo[]>([])
  const [loads, setLoads] = useState<LoadDevelopmentInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [systemFilter, setSystemFilter] = useState<string>('All')
  const [sessionFilter, setSessionFilter] = useState<SessionType | 'All'>('All')
  const [timeRange, setTimeRange] = useState<LogsTimeRange>('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<ShootingLogInfo | null>(null)
  const [maintenanceSystemId, setMaintenanceSystemId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(10)
  const [visibleColumns, setVisibleColumns] = useState<LogsColumnId[]>(() =>
    loadLogsVisibleColumns()
  )
  const columnVisible = useMemo(() => new Set<LogsColumnId>(visibleColumns), [visibleColumns])
  const [matchNudge, setMatchNudge] = useState<string | null>(null)
  const [aarPrompt, setAarPrompt] = useState<{
    logId: string
    sessionType: SessionType
  } | null>(null)
  const [aarByLog, setAarByLog] = useState<Record<string, string>>({})

  const systemsById = useMemo(() => {
    const map = new Map<string, CompleteSystemInfo>()
    for (const system of systems) map.set(system.id, system)
    return map
  }, [systems])

  const ammoById = useMemo(() => {
    const map = new Map<string, AmmoInventoryInfo>()
    for (const item of ammo) map.set(item.id, item)
    return map
  }, [ammo])

  const partsById = useMemo(() => {
    const map = new Map<string, PartInfo>()
    for (const part of parts) map.set(part.id, part)
    return map
  }, [parts])

  const load = useCallback(async () => {
    setError(null)
    try {
      const [nextLogs, nextSystems, nextParts, nextAmmo, nextLoads, nextAars] = await Promise.all([
        window.api.listLogs(),
        window.api.listSystems(),
        window.api.listParts(),
        window.api.listAmmo(),
        window.api.listLoads(),
        window.api.listAars()
      ])
      setLogs(nextLogs)
      setSystems(nextSystems)
      setParts(nextParts)
      setAmmo(nextAmmo)
      setLoads(nextLoads)
      const map: Record<string, string> = {}
      for (const aar of nextAars) {
        if (aar.logEntryId) map[aar.logEntryId] = aar.id
      }
      setAarByLog(map)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shooting logs')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; load() owns the loading/error state
    void load().finally(() => {
      if (cancelled) return
    })
    return () => {
      cancelled = true
    }
  }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const minDate =
      timeRange === 'year' ? daysAgoIso(365) : timeRange === 'month' ? daysAgoIso(30) : null

    return logs.filter((log) => {
      if (systemFilter !== 'All' && log.systemId !== systemFilter) return false
      if (sessionFilter !== 'All' && log.sessionType !== sessionFilter) return false
      if (minDate && log.date.slice(0, 10) < minDate) return false

      if (!q) return true
      const systemName = log.systemId
        ? (systemsById.get(log.systemId)?.name ?? '')
        : 'Former build'
      const cartridge = cartridgeLabel(log, ammoById)
      const hay = [systemName, log.location, cartridge, log.notes, log.sessionType]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [logs, search, systemFilter, sessionFilter, timeRange, systemsById, ammoById])

  // Show the first page again whenever a filter changes (adjusted during render, not in an effect).
  const filterKey = JSON.stringify([search, systemFilter, sessionFilter, timeRange])
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey)
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey)
    setVisibleCount(10)
  }

  const visibleLogs = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])
  const hasMore = filtered.length > visibleCount

  function openCreate(): void {
    setEditing(null)
    setModalOpen(true)
  }

  async function handleSave(input: NewShootingLogInputInfo, editingId?: string): Promise<void> {
    let savedId = editingId ?? null
    if (editingId) {
      await window.api.updateLog({ id: editingId, ...input })
      toast.success('Session updated.')
    } else {
      const created = await window.api.addLog(input)
      savedId = created.id
      toast.success('Session logged.')
    }
    await load()
    onLogged?.()

    const dismissedKey = 'materiel.matchFieldsNudgeDismissed'
    const nudgeDismissed = localStorage.getItem(dismissedKey) === '1'
    if (
      !nudgeDismissed &&
      input.sessionType === 'Match' &&
      (input.placement == null || input.percentOfWinner == null)
    ) {
      setMatchNudge(
        'Match tip: add Place and % of Winner when you have them — they power Dashboard trends.'
      )
    }

    // After a new session, scope due maintenance to that firearm (no system picker).
    if (!editingId) {
      const systemId = input.systemId ?? null
      const system = systemId ? systemsById.get(systemId) : undefined
      if (system) {
        const nextParts = await window.api.listParts()
        setParts(nextParts)
        const nextById = new Map(nextParts.map((part) => [part.id, part]))
        if (systemHasDueMaintenance(system, nextById)) {
          setMaintenanceSystemId(system.id)
        }
      }
      const sessionType: SessionType = input.sessionType ?? 'Practice'
      const shouldPromptAar =
        sessionType === 'Match' ||
        (sessionType === 'Practice' && Boolean(profile?.aarPromptOnPractice))
      if (shouldPromptAar && savedId && !aarByLog[savedId]) {
        setAarPrompt({ logId: savedId, sessionType })
      }
    }
  }

  async function openOrCreateAar(log: ShootingLogInfo): Promise<void> {
    try {
      const existing = aarByLog[log.id]
        ? await window.api.getAar(aarByLog[log.id])
        : await window.api.getAarByLog(log.id)
      if (existing) {
        onOpenAar?.(existing.id)
        return
      }
      const created = await window.api.createAar({ logEntryId: log.id })
      onOpenAar?.(created.id)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not open AAR')
    }
  }

  async function handleMaintenanceReset(partId: string): Promise<void> {
    try {
      await window.api.resetPartMaintenance(partId)
      toast.success('Maintenance reset.')
      const nextParts = await window.api.listParts()
      setParts(nextParts)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Maintenance reset failed')
    }
  }

  async function handleDelete(log: ShootingLogInfo): Promise<void> {
    const systemName = log.systemId
      ? (systemsById.get(log.systemId)?.name ?? 'session')
      : 'Former build'
    if (!window.confirm(`Delete log for “${systemName}” on ${formatLogDate(log.date)}?`)) {
      return
    }
    try {
      await window.api.deleteLog(log.id)
      toast.success('Session deleted.')
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Shooting Logs"
        description="Record Practice And Match Sessions; Rounds Update Builds And Ammo."
        actions={
          <button type="button" className="btn-primary btn-with-icon" onClick={openCreate}>
            <Icon name="add" size={16} />
            Log Session
          </button>
        }
      />

      <div className="toolbar">
        <input
          className="search-input"
          placeholder="Search logs…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search logs"
        />
        <div className="toolbar-filters">
          <label className="filter-select">
            <span className="field-label">System</span>
            <select value={systemFilter} onChange={(e) => setSystemFilter(e.target.value)}>
              <option value="All">All systems</option>
              {systems.map((system) => (
                <option key={system.id} value={system.id}>
                  {system.name}
                </option>
              ))}
            </select>
          </label>
          <div className="chip-row" role="group" aria-label="Session type filter">
            {(['All', 'Practice', 'Match'] as const).map((type) => (
              <button
                key={type}
                type="button"
                className={`chip${sessionFilter === type ? ' active' : ''}`}
                onClick={() => setSessionFilter(type)}
              >
                {type}
              </button>
            ))}
          </div>
          <div className="chip-row" role="group" aria-label="Time range">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'year', label: 'Year' },
                { id: 'month', label: 'Month' }
              ] as const
            ).map((range) => (
              <button
                key={range.id}
                type="button"
                className={`chip${timeRange === range.id ? ' active' : ''}`}
                onClick={() => setTimeRange(range.id)}
              >
                {range.label}
              </button>
            ))}
          </div>
          <ColumnVisibilityMenu
            label="Columns"
            options={LOGS_COLUMN_IDS.map((id) => ({
              id,
              label: LOGS_COLUMN_LABELS[id]
            }))}
            visible={visibleColumns}
            onChange={(next) => {
              setVisibleColumns(next)
              saveLogsVisibleColumns(next)
            }}
            onReset={() => {
              setVisibleColumns([...DEFAULT_LOGS_COLUMNS])
              saveLogsVisibleColumns([...DEFAULT_LOGS_COLUMNS])
              toast.success('Log columns reset.')
            }}
          />
        </div>
      </div>

      <PageFeedback
        loading={loading}
        loadingLabel="Loading logs…"
        error={error}
        onRetry={() => void load()}
      />

      {matchNudge ? (
        <div className="inline-nudge" role="status">
          <p>{matchNudge}</p>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => {
              localStorage.setItem('materiel.matchFieldsNudgeDismissed', '1')
              setMatchNudge(null)
            }}
          >
            Got it
          </button>
        </div>
      ) : null}

      {!loading && systems.length === 0 ? (
        <EmptyState
          icon="builds"
          title="Build first, then log"
          description="Create a complete build (or add a Frame for a pistol) so sessions have something to attach to."
          actionLabel="Go to Builds"
          onAction={() => onNavigateBuilds?.()}
        />
      ) : null}

      {!loading && systems.length > 0 && logs.length === 0 ? (
        <EmptyState
          icon="logs"
          title="Ready for your first session"
          description="Log practice or a match — rounds update barrel wear, maintenance, and ammo."
          actionLabel="Log first session"
          onAction={openCreate}
        />
      ) : null}

      {!loading && logs.length > 0 && filtered.length === 0 ? (
        <EmptyState
          icon="filter"
          actionIcon="filter"
          title="No shooting logs found for this period"
          description="Clear filters to see every logged session."
          actionLabel="Clear filters"
          onAction={() => {
            setSearch('')
            setSystemFilter('All')
            setSessionFilter('All')
            setTimeRange('all')
            setVisibleCount(10)
          }}
        />
      ) : null}

      {!loading && filtered.length > 0 ? (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {columnVisible.has('date') ? <th>Date</th> : null}
                  {columnVisible.has('barrel') ? <th>Barrel</th> : null}
                  {columnVisible.has('location') ? <th>Location</th> : null}
                  {columnVisible.has('rounds') ? <th>Rounds</th> : null}
                  {columnVisible.has('cartridge') ? <th>Cartridge</th> : null}
                  {columnVisible.has('place') ? <th>Place</th> : null}
                  {columnVisible.has('percentOfWinner') ? <th>% Of Winner</th> : null}
                  {columnVisible.has('velocity') ? <th>Velocity</th> : null}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleLogs.map((log) => {
                  const barrel = log.barrelId ? partsById.get(log.barrelId) : undefined
                  return (
                    <tr key={log.id}>
                      {columnVisible.has('date') ? (
                        <td>
                          <div className="cell-title">{formatLogDate(log.date)}</div>
                          <div className="cell-sub">{log.sessionType}</div>
                        </td>
                      ) : null}
                      {columnVisible.has('barrel') ? (
                        <td>{barrel ? partPrimaryTitle(barrel) : '—'}</td>
                      ) : null}
                      {columnVisible.has('location') ? <td>{log.location}</td> : null}
                      {columnVisible.has('rounds') ? (
                        <td>
                          <span className="rounds-badge">{log.roundsFired}</span>
                        </td>
                      ) : null}
                      {columnVisible.has('cartridge') ? (
                        <td>{cartridgeLabel(log, ammoById)}</td>
                      ) : null}
                      {columnVisible.has('place') ? (
                        <td>
                          {log.sessionType === 'Match' && log.placement != null
                            ? formatPlacement(log.placement)
                            : '—'}
                        </td>
                      ) : null}
                      {columnVisible.has('percentOfWinner') ? (
                        <td>
                          {log.sessionType === 'Match' && log.percentOfWinner != null
                            ? formatPercentOfWinner(log.percentOfWinner)
                            : '—'}
                        </td>
                      ) : null}
                      {columnVisible.has('velocity') ? (
                        <td>{log.velocity != null ? `${log.velocity} fps` : '—'}</td>
                      ) : null}
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => {
                              setEditing(log)
                              setModalOpen(true)
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => void openOrCreateAar(log)}
                          >
                            {aarByLog[log.id] ? 'View AAR' : 'Create AAR'}
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => void handleDelete(log)}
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
          {hasMore ? (
            <div className="see-more-row">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setVisibleCount((n) => n + 10)}
              >
                See More
              </button>
              <span className="muted">
                Showing {visibleLogs.length} of {filtered.length}
              </span>
            </div>
          ) : null}
        </>
      ) : null}

      {modalOpen ? (
        <LogSessionModal
          systems={systems}
          parts={parts}
          ammo={ammo}
          logs={logs}
          loads={loads}
          initial={editing}
          preferWearItems={profile?.appMode === 'simple'}
          onClose={() => {
            setModalOpen(false)
            setEditing(null)
          }}
          onSave={handleSave}
          onAmmoChanged={() => {
            void window.api.listAmmo().then(setAmmo)
          }}
          onNavigateBuilds={onNavigateBuilds}
        />
      ) : null}

      {maintenanceSystemId && systemsById.get(maintenanceSystemId) ? (
        <MaintenanceDueModal
          system={systemsById.get(maintenanceSystemId)!}
          parts={parts}
          afterLog
          onClose={() => setMaintenanceSystemId(null)}
          onReset={handleMaintenanceReset}
        />
      ) : null}

      {aarPrompt ? (
        <AarPromptModal
          sessionType={aarPrompt.sessionType}
          onLater={() => setAarPrompt(null)}
          onYes={() => {
            const logId = aarPrompt.logId
            setAarPrompt(null)
            void window.api
              .createAar({ logEntryId: logId })
              .then((aar) => onOpenAar?.(aar.id))
              .catch((err) =>
                toast.error(err instanceof Error ? err.message : 'Could not create AAR')
              )
          }}
        />
      ) : null}
    </div>
  )
}

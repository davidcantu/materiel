import { useState } from 'react'
import {
  DASHBOARD_ITEM_LABELS,
  DEFAULT_DASHBOARD_LAYOUT,
  dashboardLayoutsEqual,
  isDashboardItemVisible,
  moveDashboardItem,
  nudgeDashboardItem,
  setDashboardItemVisible,
  type DashboardItemId,
  type DashboardLayout
} from '../../../shared/dashboard-layout'
import { Icon } from './icons/Icon'
import { Modal } from './Modal'

type DashboardLayoutModalProps = {
  layout: DashboardLayout
  onChange: (next: DashboardLayout) => void
  onClose: () => void
}

const ITEM_HINTS: Partial<Record<DashboardItemId, string>> = {
  gettingStarted: 'Shows only until your first build and session are set up.'
}

export function DashboardLayoutModal({
  layout,
  onChange,
  onClose
}: DashboardLayoutModalProps): React.JSX.Element {
  const [dragId, setDragId] = useState<DashboardItemId | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const total = layout.order.length
  const isDefault = dashboardLayoutsEqual(layout, DEFAULT_DASHBOARD_LAYOUT)

  function announceMove(next: DashboardLayout, id: DashboardItemId): void {
    const position = next.order.indexOf(id) + 1
    setAnnouncement(`${DASHBOARD_ITEM_LABELS[id]} moved to position ${position} of ${total}.`)
  }

  function nudge(id: DashboardItemId, delta: -1 | 1): void {
    const next = nudgeDashboardItem(layout, id, delta)
    onChange(next)
    announceMove(next, id)
  }

  function toggle(id: DashboardItemId, visible: boolean): void {
    onChange(setDashboardItemVisible(layout, id, visible))
    setAnnouncement(`${DASHBOARD_ITEM_LABELS[id]} ${visible ? 'shown' : 'hidden'}.`)
  }

  function endDrag(): void {
    setDragId(null)
    setDropIndex(null)
  }

  function handleDragOver(event: React.DragEvent<HTMLLIElement>, index: number): void {
    if (!dragId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const rect = event.currentTarget.getBoundingClientRect()
    const after = event.clientY > rect.top + rect.height / 2
    setDropIndex(after ? index + 1 : index)
  }

  function handleDrop(event: React.DragEvent<HTMLLIElement>): void {
    event.preventDefault()
    if (dragId && dropIndex != null) {
      const from = layout.order.indexOf(dragId)
      // Dropping below the item's own slot shifts the target up by one once it is removed.
      const target = dropIndex > from ? dropIndex - 1 : dropIndex
      if (target !== from) {
        const next = moveDashboardItem(layout, dragId, target)
        onChange(next)
        announceMove(next, dragId)
      }
    }
    endDrag()
  }

  return (
    <Modal
      title="Customize dashboard"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              onChange({
                order: [...DEFAULT_DASHBOARD_LAYOUT.order],
                hidden: [...DEFAULT_DASHBOARD_LAYOUT.hidden]
              })
              setAnnouncement('Dashboard reset to the default layout.')
            }}
            disabled={isDefault}
          >
            Reset to default
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <p className="muted dash-layout-intro">
        Turn sections on or off and drag them into the order you want. Changes save as you go.
      </p>
      <ol className="dash-layout-list" aria-label="Dashboard sections">
        {layout.order.map((id, index) => {
          const label = DASHBOARD_ITEM_LABELS[id]
          const visible = isDashboardItemVisible(layout, id)
          const hint = ITEM_HINTS[id]
          const classes = [
            'dash-layout-row',
            visible ? '' : 'is-hidden',
            dragId === id ? 'is-dragging' : '',
            dropIndex === index && dragId ? 'drop-before' : '',
            dropIndex === index + 1 && index === total - 1 && dragId ? 'drop-after' : ''
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <li
              key={id}
              className={classes}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', id)
                setDragId(id)
              }}
              onDragOver={(event) => handleDragOver(event, index)}
              onDrop={handleDrop}
              onDragEnd={endDrag}
            >
              <span className="dash-layout-grip" aria-hidden="true">
                <Icon name="grip" size={18} />
              </span>
              <label className="dash-layout-label">
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={(event) => toggle(id, event.target.checked)}
                />
                <span>
                  <span className="dash-layout-name">{label}</span>
                  {hint ? <span className="dash-layout-hint">{hint}</span> : null}
                </span>
              </label>
              <span className="dash-layout-pos" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="dash-layout-moves">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${label} up`}
                  disabled={index === 0}
                  onClick={() => nudge(id, -1)}
                >
                  <Icon name="arrowUp" size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${label} down`}
                  disabled={index === total - 1}
                  onClick={() => nudge(id, 1)}
                >
                  <Icon name="arrowDown" size={16} />
                </button>
              </span>
            </li>
          )
        })}
      </ol>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </Modal>
  )
}

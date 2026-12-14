import { Icon, type IconName } from './icons/Icon'

/** Range-target tick marks: long ticks at the cardinal points, short ones between. */
const TICKS: Array<[number, number, number, number]> = Array.from({ length: 16 }, (_, i) => {
  const angle = (i * Math.PI) / 8
  const inner = i % 4 === 0 ? 44 : 52
  const r = (n: number): number => Math.round(n * 100) / 100
  return [
    r(60 + Math.cos(angle) * inner),
    r(60 + Math.sin(angle) * inner),
    r(60 + Math.cos(angle) * 60),
    r(60 + Math.sin(angle) * 60)
  ]
})

type EmptyStateProps = {
  title: string
  description?: string
  actionLabel: string
  onAction: () => void
  icon?: IconName
  actionIcon?: IconName
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon = 'inventory',
  actionIcon = 'add'
}: EmptyStateProps): React.JSX.Element {
  return (
    <div className="empty-state">
      <div className="empty-state-art" aria-hidden="true">
        <svg className="empty-state-target" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="56" />
          <circle cx="60" cy="60" r="44" />
          <circle cx="60" cy="60" r="32" className="ring-dash" />
          {TICKS.map(([x1, y1, x2, y2]) => (
            <line key={`${x1}-${y1}`} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </svg>
        <span className="empty-state-icon">
          <Icon name={icon} size={28} />
        </span>
      </div>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      <button type="button" className="btn-primary btn-with-icon" onClick={onAction}>
        <Icon name={actionIcon} size={16} />
        {actionLabel}
      </button>
    </div>
  )
}

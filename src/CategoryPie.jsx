import { useState } from 'react'
import { buildCategoryBreakdown } from './categorySeries.js'
import { money } from './format.js'

/** Donut size (px) and ring thickness. Drawn 1:1 so it stays crisp; small enough for a phone. */
const SIZE = 200
const STROKE = 30
const RADIUS = (SIZE - STROKE) / 2 - 4
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
/** Gap (px along the ring) between neighbouring slices. */
const GAP = 2

/** Slice colors by rank (CSS variables in index.css, with dark-mode values); the combined slice is grey. */
const sliceColor = (slice, index) => (slice.rest ? 'var(--viz-cat-rest)' : `var(--viz-cat-${index + 1})`)

const percent = new Intl.NumberFormat('he-IL', { style: 'percent', maximumFractionDigits: 1 })

/**
 * Donut chart of the expenses in `transactions` (the selected month's list) by category, with a legend of
 * each category's amount and share. Hovering a slice or a legend row highlights it and shows its details in the
 * middle of the donut. Tapping one selects it (`selected`, a slice's category label, reported through
 * `onSelect`); tapping it again clears the selection (null) and goes back to the month's total.
 */
export default function CategoryPie({ transactions, selected, onSelect }) {
  const { total, slices } = buildCategoryBreakdown(transactions)
  const [hovered, setHovered] = useState(null)
  const pinned = slices.some((s) => s.category === selected) ? selected : null

  if (slices.length === 0) {
    return <p className="viz-empty">אין הוצאות בחודש הזה.</p>
  }

  const activeName = hovered ?? pinned
  const active = slices.find((s) => s.category === activeName) ?? null
  const togglePinned = (category) => onSelect(pinned === category ? null : category)
  const hoverProps = (category) => ({
    onPointerEnter: (e) => e.pointerType === 'mouse' && setHovered(category),
    onPointerLeave: () => setHovered(null),
  })

  // Each slice is an arc of the same circle, drawn with a dash of its length, starting where the previous ended
  const arcs = slices.map((slice, index) => {
    const start = slices.slice(0, index).reduce((sum, s) => sum + s.share, 0) * CIRCUMFERENCE
    const length = slice.share * CIRCUMFERENCE
    return { slice, index, start, length: slices.length > 1 ? Math.max(length - GAP, 0.5) : length }
  })

  return (
    <div className="viz-root pie-root">
      <div className="pie-chart">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          width={SIZE}
          height={SIZE}
          role="img"
          aria-label="התפלגות ההוצאות של החודש לפי קטגוריה"
        >
          {/* Rotated so the first (largest) slice starts at 12 o'clock and the slices go clockwise */}
          <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
            {arcs.map(({ slice, index, start, length }) => (
              <circle
                key={slice.category}
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke={sliceColor(slice, index)}
                strokeWidth={active?.category === slice.category ? STROKE + 6 : STROKE}
                strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
                strokeDashoffset={-start}
                className={active && active.category !== slice.category ? 'pie-slice pie-slice-dim' : 'pie-slice'}
                onClick={() => togglePinned(slice.category)}
                {...hoverProps(slice.category)}
              >
                <title>{`${slice.category}: ${money.format(slice.amount)} (${percent.format(slice.share)})`}</title>
              </circle>
            ))}
          </g>
        </svg>
        <div className="pie-center" aria-live="polite">
          <div className="pie-center-label">{active ? active.category : 'סה״כ הוצאות'}</div>
          <div className="pie-center-value">{money.format(active ? active.amount : total)}</div>
          {active && <div className="pie-center-label">{percent.format(active.share)}</div>}
        </div>
      </div>

      <ul className="pie-legend">
        {slices.map((slice, index) => (
          <li key={slice.category}>
            <button
              type="button"
              className={active?.category === slice.category ? 'pie-legend-row pie-legend-active' : 'pie-legend-row'}
              aria-pressed={pinned === slice.category}
              onClick={() => togglePinned(slice.category)}
              {...hoverProps(slice.category)}
            >
              <span className="viz-swatch" style={{ background: sliceColor(slice, index) }} />
              <span className="pie-legend-name">{slice.category}</span>
              <span className="pie-legend-value">{money.format(slice.amount)}</span>
              <span className="pie-legend-share">{percent.format(slice.share)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

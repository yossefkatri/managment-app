import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buildTrendWindow } from './trendSeries.js'

/** Below this width (px) the chart uses the compact layout (phones). */
const NARROW = 520

/** Chart size and margins for a plot `width` px wide. The SVG is drawn 1:1 in px so text keeps its real size. */
function layout(width) {
  const narrow = width < NARROW
  const W = width
  const H = narrow ? 240 : 280
  const M = narrow ? { top: 12, right: 24, bottom: 28, left: 44 } : { top: 16, right: 20, bottom: 32, left: 64 }
  return { W, H, M, PW: W - M.left - M.right, PH: H - M.top - M.bottom }
}

const SERIES = [
  { key: 'income', label: 'הכנסות', color: 'var(--viz-income)' },
  { key: 'expense', label: 'הוצאות', color: 'var(--viz-expense)' },
  { key: 'balance', label: 'יתרה מצטברת', color: 'var(--viz-balance)', dashed: true },
]

const money = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat('he-IL', { notation: 'compact', maximumFractionDigits: 1 })
const monthLabel = new Intl.DateTimeFormat('he-IL', { month: 'short', year: '2-digit' })
const monthLong = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' })

const toDate = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)

function niceTicks(min, max, count = 5) {
  if (min === max) max = min + 1
  const raw = (max - min) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v))
  return ticks
}

/** Width in px of the element behind `ref`, kept up to date as it resizes. */
function useWidth(ref, fallback) {
  const [width, setWidth] = useState(fallback)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width)
      if (w > 0) setWidth(w)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return width
}

/**
 * Income, expense and cumulative balance for the selected month and the 2 months on each side of it.
 * Hovering (mouse) shows a month's details. Clicking or tapping a month pins its details box, which has a
 * button to select that month (`onSelectMonth`); only that button re-centers the window.
 */
export default function TrendChart({ transactions, selectedMonth, onSelectMonth }) {
  const points = useMemo(() => buildTrendWindow(transactions, selectedMonth), [transactions, selectedMonth])
  const [hover, setHover] = useState(null)
  const [pinnedMonth, setPinnedMonth] = useState(null)
  const plotRef = useRef(null)
  const svgRef = useRef(null)
  const width = useWidth(plotRef, 680)

  // Pinned by month, not index, so it stays correct when the window moves (and drops out when it leaves it).
  const pinnedIndex = points.findIndex((p) => p.month === pinnedMonth)
  const pinned = pinnedIndex === -1 ? null : pinnedIndex

  // Close the pinned box on a tap anywhere outside the chart.
  useEffect(() => {
    if (pinned == null) return undefined
    const onDown = (e) => {
      if (!plotRef.current?.contains(e.target)) setPinnedMonth(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [pinned])

  if (transactions.length === 0) {
    return <p className="viz-empty">אין עדיין נתונים להצגה בגרף.</p>
  }

  const { W, H, M, PW, PH } = layout(width)
  const values = points.flatMap((p) => [p.income, p.expense, p.balance])
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values))
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]

  const x = (i) => M.left + (points.length === 1 ? PW / 2 : (i / (points.length - 1)) * PW)
  const y = (v) => M.top + PH - ((v - yMin) / (yMax - yMin)) * PH
  const path = (key) => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[key])}`).join(' ')

  const indexFromEvent = (e) => {
    const rect = svgRef.current.getBoundingClientRect()
    const vx = ((e.clientX - rect.left) / rect.width) * W
    if (points.length === 1) return 0
    const i = Math.round(((vx - M.left) / PW) * (points.length - 1))
    return Math.max(0, Math.min(points.length - 1, i))
  }

  const active = pinned ?? hover
  const hp = active != null ? points[active] : null
  const tooltipLeft = hp ? (x(active) / W) * 100 : 0

  const goToMonth = () => {
    setPinnedMonth(null)
    setHover(null)
    onSelectMonth?.(pinnedMonth)
  }

  return (
    <div className="viz-root">
      <div className="viz-legend">
        {SERIES.map((s) => (
          <span key={s.key} className="viz-legend-item">
            <svg width="18" height="10" aria-hidden="true">
              <line
                x1="1" y1="5" x2="17" y2="5"
                stroke={s.color} strokeWidth="2" strokeLinecap="round"
                strokeDasharray={s.dashed ? '4 3' : undefined}
              />
            </svg>
            {s.label}
          </span>
        ))}
      </div>

      <div className="viz-plot" dir="ltr" ref={plotRef}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          role="img"
          aria-label="גרף הכנסות, הוצאות ויתרה מצטברת לפי חודש"
          onPointerMove={(e) => { if (e.pointerType === 'mouse') setHover(indexFromEvent(e)) }}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            const month = points[indexFromEvent(e)].month
            setPinnedMonth((current) => (current === month ? null : month))
          }}
          style={{ cursor: 'pointer', display: 'block', touchAction: 'pan-y' }}
        >
          {/* grid + y axis */}
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)}
                className={t === 0 ? 'viz-zero' : 'viz-grid'}
              />
              <text x={M.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="viz-tick">
                {compact.format(t)}
              </text>
            </g>
          ))}

          {/* x axis labels */}
          {points.map((p, i) => (
            <text
              key={p.month} x={x(i)} y={H - 8} textAnchor="middle"
              className={p.month === selectedMonth ? 'viz-tick viz-tick-active' : 'viz-tick'}
            >
              {monthLabel.format(toDate(p.month))}
            </text>
          ))}

          {/* crosshair */}
          {hp && <line x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + PH} className="viz-crosshair" />}

          {/* lines */}
          {SERIES.map((s) => (
            <path
              key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth="2"
              strokeLinejoin="round" strokeLinecap="round"
              strokeDasharray={s.dashed ? '6 4' : undefined}
            />
          ))}

          {/* markers (bigger on the active month) */}
          {SERIES.map((s) =>
            points.map((p, i) => (
              <circle
                key={`${s.key}-${p.month}`} cx={x(i)} cy={y(p[s.key])}
                r={active === i ? 5.5 : 3.5} fill={s.color} className="viz-marker"
              />
            )),
          )}
        </svg>

        {hp && (
          <div
            className={pinned != null ? 'viz-tooltip viz-tooltip-pinned' : 'viz-tooltip'}
            dir="rtl"
            style={{
              left: `${tooltipLeft}%`,
              transform: `translateX(${tooltipLeft > 50 ? '-100%' : '0'})`,
            }}
          >
            <div className="viz-tooltip-head">
              <div className="viz-tooltip-title">{monthLong.format(toDate(hp.month))}</div>
              {pinned != null && (
                <button type="button" className="viz-tooltip-close" aria-label="סגור" onClick={() => setPinnedMonth(null)}>
                  ✕
                </button>
              )}
            </div>
            {SERIES.map((s) => (
              <div key={s.key} className="viz-tooltip-row">
                <span className="viz-swatch" style={{ background: s.color }} />
                <span className="viz-tooltip-label">{s.label}</span>
                <span className="viz-tooltip-value">{money.format(hp[s.key])}</span>
              </div>
            ))}
            <div className="viz-tooltip-row viz-tooltip-net">
              <span className="viz-tooltip-label">נטו בחודש</span>
              <span className="viz-tooltip-value">{money.format(hp.income - hp.expense)}</span>
            </div>
            {pinned != null && onSelectMonth && hp.month !== selectedMonth && (
              <button type="button" className="viz-tooltip-go" onClick={goToMonth}>
                עבור לחודש הזה
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// Data for the dashboard's trend chart: a short window of months around the selected month.

import { toYm } from './cyclic.js'

/** Months shown on each side of the selected month (2 → a 5-month window). */
export const TREND_RADIUS = 2

/** The month `count` months after `ym` (negative goes back), as 'YYYY-MM'. */
export const addMonths = (ym, count) => toYm(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + count, 1))

/**
 * One point per month from `centerMonth - radius` to `centerMonth + radius`, with the selected month in the
 * middle: { month, income, expense, balance }. A month without transactions (including future months) has 0
 * income and expense. `balance` is cumulative and starts from everything before the window, so it matches the
 * real running balance and not just the visible months.
 */
export function buildTrendWindow(transactions, centerMonth, radius = TREND_RADIUS) {
  const firstMonth = addMonths(centerMonth, -radius)
  const lastMonth = addMonths(centerMonth, radius)
  const totals = new Map()
  let balance = 0
  for (const t of transactions) {
    const signed = t.type === 'income' ? t.amount : -t.amount
    const ym = t.date.slice(0, 7)
    if (ym < firstMonth) {
      balance += signed
    } else if (ym <= lastMonth) {
      const row = totals.get(ym) ?? { income: 0, expense: 0 }
      row[t.type] += t.amount
      totals.set(ym, row)
    }
  }

  const points = []
  for (let offset = -radius; offset <= radius; offset++) {
    const month = addMonths(centerMonth, offset)
    const { income, expense } = totals.get(month) ?? { income: 0, expense: 0 }
    balance += income - expense
    points.push({ month, income, expense, balance })
  }
  return points
}

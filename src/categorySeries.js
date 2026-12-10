// Data for the dashboard's category pie chart: the month's expenses grouped by category.

/** Most slices the pie shows; smaller categories beyond this are combined into one "rest" slice. */
export const MAX_SLICES = 8

/** Label of the combined slice. Not 'אחר', which is a real category. */
export const REST_LABEL = 'שאר הקטגוריות'

/**
 * Groups the expenses in `transactions` by category: { total, slices: [{ category, amount, share }] }.
 * Slices are sorted from the largest amount down (ties by name) and `share` is a fraction of `total` (0..1).
 * When there are more than `maxSlices` categories, the smallest ones are combined into one slice
 * labelled REST_LABEL (with `rest: true`), so the chart stays readable. Incomes are ignored.
 * Every slice has `categories`, the category names it covers: its own name, or the combined ones for the rest slice.
 */
export function buildCategoryBreakdown(transactions, maxSlices = MAX_SLICES) {
  const sums = new Map()
  for (const t of transactions) {
    if (t.type !== 'expense' || !(t.amount > 0)) continue
    sums.set(t.category, (sums.get(t.category) ?? 0) + t.amount)
  }
  const total = [...sums.values()].reduce((sum, amount) => sum + amount, 0)
  let slices = [...sums]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category, 'he'))
  if (slices.length > maxSlices) {
    const rest = slices.slice(maxSlices - 1)
    slices = [
      ...slices.slice(0, maxSlices - 1),
      {
        category: REST_LABEL,
        amount: rest.reduce((sum, s) => sum + s.amount, 0),
        rest: true,
        categories: rest.map((s) => s.category),
      },
    ]
  }
  return {
    total,
    slices: slices.map((s) => ({ categories: [s.category], ...s, share: total ? s.amount / total : 0 })),
  }
}

// Cyclic (recurring) incomes and expenses.
//
// Only the rule is stored (locally and in Drive):
//   { id, type, amount, description, category, dayOfMonth, startMonth: 'YYYY-MM', endMonth: 'YYYY-MM' | null,
//     amountChanges?: [{ fromMonth: 'YYYY-MM', amount }] }
// `amount` applies from `startMonth`; each entry in `amountChanges` (sorted by month) replaces it from its
// `fromMonth` onward. Rules saved before amount changes existed have no `amountChanges`.
// The monthly occurrences are never stored - they are generated from the rules whenever they are displayed.

const pad = (n) => String(n).padStart(2, '0')

/** 'YYYY-MM' of a Date. */
export const toYm = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`

/** The month after `ym`. */
const nextMonth = (ym) => toYm(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 1))

/** Number of days in the month `ym`. */
const daysInMonth = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate()

/**
 * Date of the rule's occurrence in `ym`. A day that doesn't exist in that month
 * (e.g. the 31st in February) moves to the month's last day.
 */
export const occurrenceDate = (dayOfMonth, ym) => `${ym}-${pad(Math.min(dayOfMonth, daysInMonth(ym)))}`

/** True when the rule produces an occurrence in month `ym`. */
export const isActiveIn = (rule, ym) => rule.startMonth <= ym && (!rule.endMonth || ym <= rule.endMonth)

/** The rule's amount in month `ym`: the latest amount change at or before `ym`, otherwise `rule.amount`. */
export function amountIn(rule, ym) {
  let amount = rule.amount
  for (const change of rule.amountChanges ?? []) {
    if (change.fromMonth <= ym) amount = change.amount
  }
  return amount
}

/**
 * Returns a copy of the rule whose amount is `amount` from `fromMonth` onward.
 * Later changes are dropped, since the new amount applies to every month from `fromMonth`.
 * A change at or before the start month simply replaces the rule's amount.
 */
export function withAmountChange(rule, fromMonth, amount) {
  if (fromMonth <= rule.startMonth) return { ...rule, amount, amountChanges: [] }
  const earlier = (rule.amountChanges ?? []).filter((c) => c.fromMonth < fromMonth)
  return { ...rule, amountChanges: [...earlier, { fromMonth, amount }] }
}

/**
 * Like withAmountChange, but keeps changes that were already set for later months. Used when an imported charge
 * sets the amount: importing an old month must not undo a newer amount.
 */
export function withAmountSetIn(rule, month, amount) {
  const later = (rule.amountChanges ?? []).filter((c) => c.fromMonth > month)
  const changed = withAmountChange(rule, month, amount)
  return { ...changed, amountChanges: [...changed.amountChanges, ...later] }
}

/** Returns a copy of the rule without the amount change that starts in `fromMonth`. */
export const withoutAmountChange = (rule, fromMonth) => ({
  ...rule,
  amountChanges: (rule.amountChanges ?? []).filter((c) => c.fromMonth !== fromMonth),
})

/**
 * Generates the occurrences of every rule for the months `fromMonth`..`toMonth` (inclusive).
 * Each occurrence looks like a normal transaction, plus `cyclicId` pointing back at its rule.
 * Its id is derived from the rule and the month, so it stays the same across renders.
 */
export function expandCyclic(rules, fromMonth, toMonth) {
  const result = []
  for (const rule of rules) {
    const first = rule.startMonth > fromMonth ? rule.startMonth : fromMonth
    const last = rule.endMonth && rule.endMonth < toMonth ? rule.endMonth : toMonth
    for (let ym = first; ym <= last; ym = nextMonth(ym)) {
      result.push({
        id: `cyclic-${rule.id}-${ym}`,
        cyclicId: rule.id,
        type: rule.type,
        amount: amountIn(rule, ym),
        description: rule.description,
        category: rule.category,
        date: occurrenceDate(rule.dayOfMonth, ym),
      })
    }
  }
  return result
}

/** The earliest start month among the rules, or null when there are none. */
export const firstCyclicMonth = (rules) =>
  rules.reduce((min, r) => (min === null || r.startMonth < min ? r.startMonth : min), null)

/**
 * Merges this device's rules into the cloud copy, the same way mergeTransactions does for
 * transactions: a rule with the same id already in the cloud keeps the cloud version.
 */
export function mergeCyclic(cloud, local) {
  const ids = new Set(cloud.map((r) => r.id))
  const added = local.filter((r) => !ids.has(r.id))
  return { merged: [...cloud, ...added], addedCount: added.length }
}

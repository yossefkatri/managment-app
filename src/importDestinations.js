// What each approved import row becomes. A row's `destination` is one of:
//   'transaction' - a one-time transaction
//   'new-cyclic'  - a new recurring transaction that starts in the row's month
//   'cyclic'      - the month's charge of an existing recurring transaction (`row.cyclicId`). No transaction is
//                   added, since the rule already counts that month; the rule's amount is updated from that month
//                   on when it differs, unless `row.updateAmount` is false.

import { amountIn, expandCyclic, isActiveIn, withAmountSetIn } from './cyclic.js'
import { monthOf } from './format.js'
import { isRowComplete, isRowSelected, merchantKey, rowsToTransactions } from './importTransactions.js'

/** The recurring rules a row can be assigned to: the same type, and active in the row's month. */
export const assignableRules = (row, rules) =>
  isRowComplete(row) ? rules.filter((rule) => rule.type === row.type && isActiveIn(rule, monthOf(row.date))) : []

/** The recurring rule a 'new-cyclic' row creates: the same day every month, with no end. */
export function rowToRule(row, fileId, categories) {
  const { date, ...fields } = rowsToTransactions([row], fileId, categories)[0]
  return { ...fields, dayOfMonth: Number(date.slice(8, 10)), startMonth: monthOf(date), endMonth: null }
}

/**
 * The months after the first one that new recurring rows would fill, as transactions. Given to findDuplicates so
 * that a later charge of the same merchant in the file is flagged too.
 */
export function upcomingOccurrences(rows, fileId, categories) {
  const complete = rows.filter(isRowComplete)
  const lastMonth = complete.reduce((max, row) => (monthOf(row.date) > max ? monthOf(row.date) : max), '')
  return complete
    .filter((row) => row.destination === 'new-cyclic' && row.selected !== false)
    .flatMap((row) => expandCyclic([rowToRule(row, fileId, categories)], monthOf(row.date), lastMonth).slice(1))
}

/** One-time transactions of the same merchant in later months, which a new recurring transaction would double. */
export function laterOneTimeCharges(row, transactions) {
  const merchant = merchantKey(row.description)
  if (!merchant || !isRowComplete(row)) return []
  return transactions.filter(
    (tx) =>
      !tx.cyclicId &&
      tx.type === row.type &&
      monthOf(tx.date) > monthOf(row.date) &&
      merchantKey(tx.description) === merchant,
  )
}

/**
 * Decides which rows will be handled. Returns a Map from row key to { selected, problem }, where `problem` is why
 * an assigned row can't be: 'no-rule' (none chosen, or not active that month) or 'month-taken' (another row is
 * already that rule's charge for the month, so this one would go uncounted).
 */
export function resolveRows(rows, duplicates, rules) {
  const resolved = new Map()
  const taken = new Set()
  for (const row of rows) {
    let problem = null
    let selected = isRowSelected(row, duplicates.get(row.key))
    if (row.destination === 'cyclic' && isRowComplete(row)) {
      const charge = `${row.cyclicId}\u0000${monthOf(row.date)}`
      if (!assignableRules(row, rules).some((rule) => rule.id === row.cyclicId)) problem = 'no-rule'
      else if (taken.has(charge)) problem = 'month-taken'
      if (problem) selected = false
      if (selected) taken.add(charge)
    }
    resolved.set(row.key, { selected, problem })
  }
  return resolved
}

/** Returns `data` with the approved rows of the import file applied. */
export function applyRows(data, rows, fileId) {
  const added = []
  const newRules = []
  let cyclic = data.cyclic
  // By date, so that several months of one bill leave the newest amount in effect
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const month = monthOf(row.date)
    const rule = row.destination === 'cyclic' && assignableRules(row, cyclic).find((r) => r.id === row.cyclicId)
    if (rule) {
      const amount = Number(row.amount)
      if (row.updateAmount === false || amountIn(rule, month) === amount) continue
      cyclic = cyclic.map((r) => (r === rule ? withAmountSetIn(rule, month, amount) : r))
    } else if (row.destination === 'new-cyclic') {
      newRules.push(rowToRule(row, fileId, data.categories))
    } else {
      // Also a row whose rule was just deleted or ended on another device: better a one-time charge than a lost one
      added.push(row)
    }
  }
  return {
    ...data,
    transactions: [...data.transactions, ...rowsToTransactions(added, fileId, data.categories)],
    cyclic: [...cyclic, ...newRules],
  }
}

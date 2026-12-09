// Custom categories that the user adds next to the built-in CATEGORIES.
//
// Stored (locally and in Drive) as an array of { type: 'income' | 'expense', name }.
// Transactions and cyclic rules keep storing their category as a plain name string, so renaming or
// deleting a custom category rewrites every transaction and rule of the same type that uses it.

import { CATEGORIES } from './format.js'

/** The category that deleted custom categories fall back to. It is built in for both types. */
export const FALLBACK_CATEGORY = 'אחר'

/** Same type and name (the name compared after trimming). */
const sameCategory = (type, name) => (c) => c.type === type && c.name === name.trim()

/**
 * Keeps only well-formed entries ({ type: 'income' | 'expense', name: non-empty string }), trimmed and without
 * duplicates or names that clash with a built-in category. Used when reading localStorage or a Drive file,
 * which may be older (no custom categories at all) or edited by hand.
 */
export function cleanCustomCategories(list) {
  if (!Array.isArray(list)) return []
  const result = []
  for (const entry of list) {
    const type = entry?.type
    const name = typeof entry?.name === 'string' ? entry.name.trim() : ''
    if (!CATEGORIES[type] || !name) continue
    if (CATEGORIES[type].includes(name) || result.some(sameCategory(type, name))) continue
    result.push({ type, name })
  }
  return result
}

/**
 * The names to pick from for `type`: the built-in ones, then the custom ones in the order they were added,
 * with the fallback category ('אחר') kept last.
 */
export function categoryNames(type, customCategories) {
  const builtIn = CATEGORIES[type].filter((name) => name !== FALLBACK_CATEGORY)
  const custom = customCategories.filter((c) => c.type === type).map((c) => c.name)
  return [...builtIn, ...custom, ...(CATEGORIES[type].includes(FALLBACK_CATEGORY) ? [FALLBACK_CATEGORY] : [])]
}

/** True when `name` is a custom category of `type` (built-in categories can't be renamed or deleted). */
export const isCustomCategory = (type, name, customCategories) => customCategories.some(sameCategory(type, name))

/**
 * Checks a new name for a category of `type`. Returns a Hebrew error message, or null when the name is fine.
 * `currentName` is the custom category being renamed: keeping its own name is allowed.
 */
export function categoryNameError(type, name, customCategories, currentName = null) {
  const trimmed = name.trim()
  if (!trimmed) return 'יש להזין שם לקטגוריה.'
  if (trimmed === currentName) return null
  if (categoryNames(type, customCategories).includes(trimmed)) return 'כבר קיימת קטגוריה בשם הזה.'
  return null
}

/** How many transactions and cyclic rules of `type` use the category `name`. */
export const categoryUsage = (data, type, name) =>
  [...data.transactions, ...data.cyclic].filter((item) => item.type === type && item.category === name).length

/** Returns `data` with the custom category added. Assumes the name passed categoryNameError. */
export const withCategoryAdded = (data, type, name) => ({
  ...data,
  customCategories: [...data.customCategories, { type, name: name.trim() }],
})

/** Replaces the category of every transaction or rule of `type` whose category is `from`. */
const recategorize = (list, type, from, to) =>
  list.map((item) => (item.type === type && item.category === from ? { ...item, category: to } : item))

/**
 * Returns `data` with the custom category `oldName` of `type` renamed to `newName`, and every transaction and
 * cyclic rule of that type moved to the new name. Assumes the new name passed categoryNameError.
 */
export function withCategoryRenamed(data, type, oldName, newName) {
  const name = newName.trim()
  return {
    ...data,
    transactions: recategorize(data.transactions, type, oldName, name),
    cyclic: recategorize(data.cyclic, type, oldName, name),
    customCategories: data.customCategories.map((c) => (c.type === type && c.name === oldName ? { type, name } : c)),
  }
}

/**
 * Returns `data` without the custom category `name` of `type`. Its transactions and cyclic rules move to
 * the fallback category ('אחר').
 */
export function withCategoryDeleted(data, type, name) {
  return {
    ...data,
    transactions: recategorize(data.transactions, type, name, FALLBACK_CATEGORY),
    cyclic: recategorize(data.cyclic, type, name, FALLBACK_CATEGORY),
    customCategories: data.customCategories.filter((c) => !(c.type === type && c.name === name)),
  }
}

/**
 * Merges this device's custom categories into the cloud copy: the union by type + name, cloud ones first.
 * Returns { merged, addedCount } like mergeTransactions.
 */
export function mergeCustomCategories(cloud, local) {
  const added = local.filter((c) => !cloud.some(sameCategory(c.type, c.name)))
  return { merged: [...cloud, ...added], addedCount: added.length }
}

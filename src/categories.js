// The user's categories: the built-in ones (CATEGORIES) to start with, which the user can rename, delete and add to.
//
// Stored (locally and in Drive) as one ordered array of { type: 'income' | 'expense', name } holding every
// category, built-in ones included. Transactions and cyclic rules keep storing their category as a plain name
// string, so renaming or deleting a category rewrites every transaction and rule of the same type that uses it.

import { CATEGORIES } from './format.js'

/**
 * The category that deleted categories fall back to. It exists for both types and can't be renamed or deleted,
 * so a transaction always has a category to move to.
 */
export const FALLBACK_CATEGORY = 'אחר'

const TYPES = ['income', 'expense']

/** Same type and name (the name compared after trimming). */
const sameCategory = (type, name) => (c) => c.type === type && c.name === name.trim()

/** The built-in categories as a stored list. */
const defaultCategories = () => TYPES.flatMap((type) => CATEGORIES[type].map((name) => ({ type, name })))

/**
 * Turns the stored list into a clean one: well-formed entries only ({ type: 'income' | 'expense', name: non-empty
 * string }), trimmed, without duplicates, and with the fallback category present for both types.
 * When there is no stored list (localStorage or a Drive file from before categories became editable) it starts
 * from the built-in categories plus `legacyCustom`, the custom categories the older format kept on their own.
 */
export function cleanCategories(list, legacyCustom = []) {
  const source = Array.isArray(list)
    ? list
    : [...defaultCategories(), ...(Array.isArray(legacyCustom) ? legacyCustom : [])]
  const result = []
  for (const entry of source) {
    const type = entry?.type
    const name = typeof entry?.name === 'string' ? entry.name.trim() : ''
    if (!TYPES.includes(type) || !name || result.some(sameCategory(type, name))) continue
    result.push({ type, name })
  }
  for (const type of TYPES) {
    if (!result.some(sameCategory(type, FALLBACK_CATEGORY))) result.push({ type, name: FALLBACK_CATEGORY })
  }
  return result
}

/** The names to pick from for `type`, in the stored order, with the fallback category ('אחר') kept last. */
export function categoryNames(type, categories) {
  const names = categories.filter((c) => c.type === type && c.name !== FALLBACK_CATEGORY).map((c) => c.name)
  return [...names, FALLBACK_CATEGORY]
}

/** True when the category can be renamed or deleted: every category except the fallback ('אחר'). */
export const isEditableCategory = (name) => name !== FALLBACK_CATEGORY

/**
 * Checks a new name for a category of `type`. Returns a Hebrew error message, or null when the name is fine.
 * `currentName` is the category being renamed: keeping its own name is allowed.
 */
export function categoryNameError(type, name, categories, currentName = null) {
  const trimmed = name.trim()
  if (!trimmed) return 'יש להזין שם לקטגוריה.'
  if (trimmed === currentName) return null
  if (categoryNames(type, categories).includes(trimmed)) return 'כבר קיימת קטגוריה בשם הזה.'
  return null
}

/** How many transactions and cyclic rules of `type` use the category `name`. */
export const categoryUsage = (data, type, name) =>
  [...data.transactions, ...data.cyclic].filter((item) => item.type === type && item.category === name).length

/** Returns `data` with the category added. Assumes the name passed categoryNameError. */
export const withCategoryAdded = (data, type, name) => ({
  ...data,
  categories: [...data.categories, { type, name: name.trim() }],
})

/** Replaces the category of every transaction or rule of `type` whose category is `from`. */
const recategorize = (list, type, from, to) =>
  list.map((item) => (item.type === type && item.category === from ? { ...item, category: to } : item))

/**
 * Returns `data` with the category `oldName` of `type` renamed to `newName` (keeping its place in the list), and
 * every transaction and cyclic rule of that type moved to the new name. Assumes the new name passed
 * categoryNameError and that `oldName` is editable.
 */
export function withCategoryRenamed(data, type, oldName, newName) {
  const name = newName.trim()
  return {
    ...data,
    transactions: recategorize(data.transactions, type, oldName, name),
    cyclic: recategorize(data.cyclic, type, oldName, name),
    categories: data.categories.map((c) => (c.type === type && c.name === oldName ? { type, name } : c)),
  }
}

/**
 * Returns `data` without the category `name` of `type`. Its transactions and cyclic rules move to the fallback
 * category ('אחר'). Assumes `name` is editable.
 */
export function withCategoryDeleted(data, type, name) {
  return {
    ...data,
    transactions: recategorize(data.transactions, type, name, FALLBACK_CATEGORY),
    cyclic: recategorize(data.cyclic, type, name, FALLBACK_CATEGORY),
    categories: data.categories.filter((c) => !(c.type === type && c.name === name)),
  }
}

/**
 * Merges this device's categories into the cloud copy: the union by type + name, cloud ones first.
 * Returns { merged, addedCount } like mergeTransactions.
 */
export function mergeCategories(cloud, local) {
  const added = local.filter((c) => !cloud.some(sameCategory(c.type, c.name)))
  return { merged: [...cloud, ...added], addedCount: added.length }
}

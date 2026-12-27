// Combines this device's changes with changes another device saved to Drive in the meantime.
// `base` is the last version both sides agreed on, which is how a deletion is told apart from an addition.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const idOf = (item) => item.id
const categoryKey = (category) => `${category.type}\u0000${category.name}`

/**
 * Merges one list. Additions from both sides stay and deletions stay deleted. When both sides edited the same
 * item the device's version wins, and an edited item beats a deletion. Keeps the cloud's order, then adds the
 * device's own items.
 */
function mergeList(base, local, remote, keyOf = idOf) {
  const baseByKey = new Map(base.map((item) => [keyOf(item), item]))
  const localByKey = new Map(local.map((item) => [keyOf(item), item]))
  const remoteKeys = new Set(remote.map(keyOf))
  const result = []
  for (const remoteItem of remote) {
    const key = keyOf(remoteItem)
    const baseItem = baseByKey.get(key)
    const localItem = localByKey.get(key)
    if (localItem) result.push(baseItem && same(localItem, baseItem) ? remoteItem : localItem)
    else if (!baseItem || !same(remoteItem, baseItem)) result.push(remoteItem)
  }
  for (const localItem of local) {
    const key = keyOf(localItem)
    if (remoteKeys.has(key)) continue
    const baseItem = baseByKey.get(key)
    if (!baseItem || !same(localItem, baseItem)) result.push(localItem)
  }
  return result
}

/** Adds back categories that merged items still use, e.g. deleted on one device while the other added to them. */
function withUsedCategories(categories, items) {
  const result = [...categories]
  const known = new Set(categories.map(categoryKey))
  for (const { type, category } of items) {
    const entry = { type, name: category }
    if (!category || known.has(categoryKey(entry))) continue
    known.add(categoryKey(entry))
    result.push(entry)
  }
  return result
}

/** Merges whole data sets ({ transactions, cyclic, categories, importedFiles }); see mergeList for the rules. */
export function mergeThreeWay(base, local, remote) {
  const transactions = mergeList(base.transactions, local.transactions, remote.transactions)
  const cyclic = mergeList(base.cyclic, local.cyclic, remote.cyclic)
  const categories = mergeList(base.categories, local.categories, remote.categories, categoryKey)
  return {
    transactions,
    cyclic,
    categories: withUsedCategories(categories, [...transactions, ...cyclic]),
    importedFiles: mergeList(base.importedFiles ?? [], local.importedFiles ?? [], remote.importedFiles ?? []),
  }
}

// Merges this device's transactions into the cloud copy.
// A local transaction is considered to already exist in the cloud when it has the same id, or the same
// type + amount + category + description + date. In that case the cloud version wins; everything else from the
// device is added. Device rows are never compared with each other, so two equal purchases on one day both stay.

const entityKey = (t) => [t.type, t.amount, t.category, (t.description ?? '').trim(), t.date].join('\u0000')

export function mergeTransactions(cloud, local) {
  const ids = new Set(cloud.map((t) => t.id))
  const cloudKeys = new Set(cloud.map(entityKey))
  const added = []
  for (const t of local) {
    if (ids.has(t.id) || cloudKeys.has(entityKey(t))) continue
    added.push(t)
    ids.add(t.id)
  }
  return { merged: [...cloud, ...added], addedCount: added.length }
}

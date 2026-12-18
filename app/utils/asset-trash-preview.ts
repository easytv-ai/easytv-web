import type { AssetDeletePreview } from '~/api/asset'

/** 只展示服务端核验的资产。任何一批缺失或互相矛盾都改用旧版确认提示。 */
export async function assetTrashPreview(ids: number[], load: (batch: number[]) => Promise<AssetDeletePreview | null>) {
  const unique = [...new Set(ids)]
  const eligible: number[] = []
  let protectedCount = 0
  let missing = 0
  let legacy = 0
  let retained = 0
  let unresolved = 0
  let releasable = 0
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100)
    const data = await load(batch)
    if (!data || ![data.legacy_bytes, data.retained_bytes, data.unresolved_count, data.releasable_bytes].every(value => Number.isFinite(value) && value >= 0))
      return null
    const blocked = new Set([...(data.protected ?? []), ...(data.in_use ?? []).map(hit => hit.id)])
    const absent = new Set(data.missing ?? [])
    const movable = new Set(data.trashed ?? [])
    for (const id of batch) {
      if (Number(blocked.has(id)) + Number(absent.has(id)) + Number(movable.has(id)) !== 1)
        return null
      if (blocked.has(id))
        protectedCount++
      else if (absent.has(id))
        missing++
      else
        eligible.push(id)
    }
    legacy += data.legacy_bytes
    retained += data.retained_bytes
    unresolved += data.unresolved_count
    releasable += data.releasable_bytes
  }
  return { eligible, protectedCount, missing, legacy, retained, unresolved, releasable }
}

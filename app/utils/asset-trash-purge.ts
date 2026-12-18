import type { AssetPurgeBatch } from '~/api/asset'
import type { ApiResponse, Paged } from '~/types/creative'

/** 清空前读完当前空间的回收站，再确认并按固定 ID 提交。边删边翻页会漏掉前移的记录。 */
export async function collectTrashIds<T extends { id: number }>(
  load: (page: number) => Promise<Paged<T> | null>,
  canPurge: (item: T) => boolean,
) {
  const ids = new Set<number>()
  let total: number | undefined
  for (let page = 1; ; page++) {
    const data = await load(page)
    if (!data || !Number.isSafeInteger(data.total) || data.total < 0)
      return null
    total ??= data.total
    if (data.total !== total || (!data.items?.length && total > 0))
      return null
    for (const item of data.items ?? []) {
      if (!Number.isSafeInteger(item.id) || item.id <= 0 || ids.has(item.id) || !canPurge(item))
        return null
      ids.add(item.id)
    }
    if (ids.size >= total)
      return ids.size === total ? [...ids] : null
  }
}

/** 仅统计本次请求中后端明确确认的结果。中途断网时不重试，也不继续发送下一批。 */
export async function purgeTrashBatches(
  ids: number[],
  submit: (batch: number[]) => Promise<ApiResponse<AssetPurgeBatch> | null>,
) {
  const unique = [...new Set(ids)]
  const result = {
    purged: [] as number[], retained: 0, queued: 0, protected: 0, unresolved: 0, missing: 0,
    unknown: unique.length, error: '',
  }
  // 服务端逐条核验引用和文件归属，小批串行处理，避免挤占其他请求。
  for (let index = 0; index < unique.length; index += 20) {
    const batch = unique.slice(index, index + 20)
    const response = await submit(batch).catch(() => null)
    if (!response?.success || !response.data) {
      result.error = response?.message || ''
      break
    }
    const data = response.data
    for (const id of batch) {
      if (data.purged?.includes(id)) {
        result.purged.push(id)
        if (data.retained?.includes(id)) result.retained++
        if (data.queued?.includes(id)) result.queued++
      }
      else if (data.unresolved?.includes(id)) result.unresolved++
      else if (data.protected?.includes(id)) result.protected++
      else if (data.missing?.includes(id)) result.missing++
      else continue
      result.unknown--
    }
  }
  return result
}

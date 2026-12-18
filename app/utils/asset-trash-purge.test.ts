import { describe, expect, it, vi } from 'vitest'
import { collectTrashIds, purgeTrashBatches } from './asset-trash-purge'

const pageOf = (total: number, ...ids: number[]) => ({ total, items: ids.map(id => ({ id })) })
const ok = (purged: number[]) => ({
  success: true,
  data: { purged, queued: purged, retained: [], protected: [], unresolved: [], missing: [] },
})

describe('清空素材回收站', () => {
  it('确认前读取所有分页，没有加载过的条目也列入清单', async () => {
    const pages = [pageOf(5, 9, 8), pageOf(5, 7, 6), pageOf(5, 5)]
    const load = vi.fn(async (page: number) => pages[page - 1] ?? null)
    expect(await collectTrashIds(load, () => true)).toEqual([9, 8, 7, 6, 5])
    expect(load.mock.calls).toEqual([[1], [2], [3]])
  })

  it.each([
    { second: pageOf(3, 2), scenario: '跨页重复' },
    { second: pageOf(3, 5), scenario: '其他空间' },
    { second: pageOf(2, 3), scenario: '总数变化' },
    { second: pageOf(3), scenario: '提前返回空页' },
    { second: null, scenario: '第二页读取失败' },
  ])('$scenario 时放弃清空，不返回部分清单', async ({ second }) => {
    const load = async (page: number) => page === 1 ? pageOf(3, 1, 2) : second
    expect(await collectTrashIds(load, row => row.id !== 5)).toBeNull()
  })

  it('分批串行，按服务端的实际结果区分记录与文件状态', async () => {
    const ids = Array.from({ length: 43 }, (_, i) => i + 1)
    const send = vi.fn(async (batch: number[]) => batch[0] === 21 ? {
      success: true,
      data: {
        purged: [21, 22], retained: [22], queued: [21], protected: [23],
        unresolved: [24], missing: batch.slice(4),
      },
    } : ok(batch))
    const result = await purgeTrashBatches([...ids, 21], send)
    expect(send.mock.calls.map(([batch]) => batch.length)).toEqual([20, 20, 3])
    expect(result).toMatchObject({
      purged: [...ids.slice(0, 22), 41, 42, 43], retained: 1, queued: 24,
      protected: 1, unresolved: 1, missing: 16, unknown: 0,
    })
  })

  it('单项被拒绝时保留原因，未确认的条目不能算作已删除', async () => {
    const send = vi.fn(async () => ({ success: false, message: 'protected' }))
    expect(await purgeTrashBatches([12], send)).toMatchObject({ error: 'protected', purged: [] })
    expect(send).toHaveBeenCalledOnce()
    expect(await purgeTrashBatches([12], async () => ok([99]))).toMatchObject({ purged: [], unknown: 1 })
  })

  it('中途切换空间或断网时保留前一批结果，不重试、不发下一批', async () => {
    for (const interrupted of [async () => null, async () => { throw new Error('offline') }]) {
      const ids = Array.from({ length: 45 }, (_, i) => i + 1)
      const send = vi.fn(async (batch: number[]) => batch[0] === 1 ? ok(batch) : interrupted())
      expect(await purgeTrashBatches(ids, send)).toMatchObject({ purged: ids.slice(0, 20), unknown: 25 })
      expect(send).toHaveBeenCalledTimes(2)
    }
  })
})

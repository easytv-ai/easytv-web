import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import assetApi, { type AssetQuery } from '~/api/asset'
import type { Asset } from '~/types/creative'
import { useAssetBrowser } from './useAssetBrowser'

vi.mock('~/api/asset', () => ({ default: { list: vi.fn() } }))

function page(id: number, total = 1) {
  return { success: true, data: { items: [{ id } as Asset], total } }
}

function setup(workspaceCurrent = () => true) {
  const query = ref<AssetQuery>({ source: 'generated', keyword: 'cat', sort: 'oldest', retention: 'unused' })
  const onError = vi.fn()
  const browser = useAssetBrowser({ filters: () => query.value, workspaceCurrent, onError })
  return { ...browser, query, onError }
}

describe('asset browser', () => {
  beforeEach(() => {
    vi.mocked(assetApi.list).mockReset()
  })

  it('lists all projects directly and keeps the same filters while paging', async () => {
    const { query, listing, assets, reload } = setup()
    vi.mocked(assetApi.list).mockResolvedValueOnce(page(10, 2)).mockResolvedValueOnce(page(11, 2))
    const filters = { ...query.value, page_size: 24 }
    await reload()
    expect(assetApi.list).toHaveBeenCalledWith({ ...filters, page: 1 })
    query.value.keyword = 'dog'
    await listing.value.loadMore()
    expect(assetApi.list).toHaveBeenLastCalledWith({ ...filters, page: 2 })
    expect(assets.value.map(a => a.id)).toEqual([10, 11])
  })

  it.each(['generated', 'library', 'upload'] as const)('lists %s assets directly before and after filtering by project', async (source) => {
    const { query, listing, reload, assets } = setup()
    const base = { source, ...(source === 'library' ? { category: 'video' as const } : {}) }
    vi.mocked(assetApi.list).mockResolvedValue(page(1, 8))
    for (const filter of [{}, { project_id: 0 }, { project_id: 42 }, { project_state: 'trashed' }, {}] as const) {
      query.value = { ...base, ...filter }
      await reload()
      expect(assetApi.list).toHaveBeenLastCalledWith({ ...base, ...filter, page: 1, page_size: 24 })
      expect(listing.value.total).toBe(8)
      expect(assets.value[0]?.id).toBe(1)
    }
  })

  it('loads the next page when previewing the last two assets', async () => {
    const { reload, assets, loadPreviewMore } = setup()
    vi.mocked(assetApi.list)
      .mockResolvedValueOnce({ success: true, data: { items: [1, 2, 3].map(id => ({ id } as Asset)), total: 4 } })
      .mockResolvedValueOnce(page(4, 4))
    await reload()
    await loadPreviewMore(1)
    expect(assetApi.list).toHaveBeenCalledTimes(1)
    await loadPreviewMore(2)
    expect(assets.value.map(a => a.id)).toEqual([1, 2, 3, 4])
  })

  it('stays busy between tabs until the new request confirms an empty result', async () => {
    const { listing, clear, reload, assets } = setup()
    vi.mocked(assetApi.list).mockResolvedValueOnce(page(1)).mockResolvedValueOnce({ success: true, data: { items: [], total: 0 } })
    await reload()
    clear()
    expect(assets.value).toEqual([])
    expect(listing.value.busy).toBe(true)
    const pending = reload()
    expect(listing.value.busy).toBe(true)
    await pending
    expect(listing.value.busy).toBe(false)
    expect(listing.value.total).toBe(0)
  })

  it('ignores late results and errors after switching workspaces', async () => {
    const { reload, clear, assets, onError } = setup()
    const previous = Promise.withResolvers<ReturnType<typeof page>>()
    const failed = Promise.withResolvers<ReturnType<typeof page>>()
    vi.mocked(assetApi.list).mockReturnValueOnce(previous.promise).mockReturnValueOnce(failed.promise).mockResolvedValueOnce(page(7))
    const first = reload()
    const second = reload()
    clear()
    await reload()
    previous.resolve(page(99))
    failed.reject(new Error('stale'))
    await Promise.all([first, second])
    expect(assets.value.map(a => a.id)).toEqual([7])
    expect(onError).not.toHaveBeenCalled()
  })

  it('another tab changes workspace before paging or during the request', async () => {
    let current = true
    const { listing, reload, assets, onError } = setup(() => current)
    const late = Promise.withResolvers<ReturnType<typeof page>>()
    vi.mocked(assetApi.list).mockResolvedValueOnce(page(3, 2)).mockReturnValueOnce(late.promise)
    await reload()
    current = false
    await listing.value.loadMore()
    expect(assetApi.list).toHaveBeenCalledOnce()
    current = true
    const pending = listing.value.loadMore()
    current = false
    late.resolve(page(4, 2))
    await pending
    expect(assets.value.map(row => row.id)).toEqual([3])
    expect(onError).not.toHaveBeenCalled()
  })

  it('restarts paging if another tab removed the first row, keeping the asset that moved forward', async () => {
    const { listing, reload, assets } = setup()
    const rows = (start: number) => Array.from({ length: 24 }, (_, i) => ({ id: start + i } as Asset))
    vi.mocked(assetApi.list)
      .mockResolvedValueOnce({ success: true, data: { items: rows(1), total: 25 } })
      .mockResolvedValueOnce({ success: true, data: { items: [], total: 24 } })
      .mockResolvedValueOnce({ success: true, data: { items: rows(2), total: 24 } })
    await reload()
    await listing.value.loadMore()
    expect(vi.mocked(assetApi.list).mock.calls.map(([query]) => query?.page)).toEqual([1, 2, 1])
    expect(assets.value).toEqual(rows(2))
    expect(listing.value.hasMore).toBe(false)
    expect(listing.value.loadingMore).toBe(false)
  })

  it('can retry a failed request', async () => {
    const { listing, reload, assets, onError } = setup()
    vi.mocked(assetApi.list).mockResolvedValueOnce({ success: false, message: 'try again' }).mockResolvedValueOnce(page(8))
    await reload()
    expect(listing.value.failed).toBe(true)
    expect(onError).toHaveBeenCalledWith('try again')
    await reload()
    expect(assets.value[0]?.id).toBe(8)
    expect(listing.value.failed).toBe(false)
  })
})

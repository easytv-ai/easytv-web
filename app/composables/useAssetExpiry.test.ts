import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import assetApi, { type AssetQuery } from '~/api/asset'
import { useAssetExpiry } from './useAssetExpiry'

vi.mock('~/api/asset', () => ({ default: { list: vi.fn(), expiring: vi.fn() } }))

function page(total: number) {
  return { success: true, data: { items: [], total } }
}

describe('asset expiry counts', () => {
  let scope = effectScope()
  const query = ref<AssetQuery>()
  function setup() {
    return scope.run(() => useAssetExpiry(() => query.value, () => true))!
  }

  beforeEach(() => {
    vi.useFakeTimers()
    scope = effectScope()
    query.value = { source: 'generated' }
    vi.mocked(assetApi.expiring).mockImplementation(async source => page(source === 'generated' ? 3 : 0))
  })
  afterEach(() => {
    scope.stop()
    vi.resetAllMocks()
    vi.useRealTimers()
  })

  it('counts only the current source, without extra list requests for unfiltered or empty tabs', async () => {
    const { refresh, total } = setup()
    await refresh()
    expect(vi.mocked(assetApi.expiring).mock.calls).toEqual([['generated']])
    expect(total.value).toBe(3)
    query.value = { source: 'upload', type: 'video' }
    expect(total.value).toBe(0)
    await refresh()
    expect(total.value).toBe(0)
    query.value = { source: 'library' }
    await refresh()
    query.value = undefined
    await refresh()
    expect(total.value).toBe(0)
    expect(vi.mocked(assetApi.expiring).mock.calls).toEqual([['generated'], ['upload']])
    await vi.runAllTimersAsync()
    expect(assetApi.list).not.toHaveBeenCalled()
  })

  it('counts the full upload countdown independently of the advance notice setting', async () => {
    query.value = { source: 'upload' }
    const { refresh, total, policy } = setup()
    for (const notice_days of [7, 1]) {
      const retention_policy = { enabled: true, generated_days: 30, upload_days: 30, compose_days: 30, notice_days }
      vi.mocked(assetApi.expiring).mockResolvedValueOnce({
        success: true, data: { ...page(98).data, retention_policy },
      })
      await refresh()
      expect(total.value).toBe(98)
      expect(policy.value?.upload_days).toBe(30)
    }
  })

  it('keeps the exact count in the menu and caps only the reminder above 99', async () => {
    const { refresh, sourceTotal, badge, total } = setup()
    query.value = { source: 'upload' }
    for (const n of [98, 99, 100, 125]) {
      vi.mocked(assetApi.expiring).mockResolvedValueOnce(page(n))
      expect(await refresh()).toBe(n)
      expect(sourceTotal.value).toBe(n)
      expect(total.value).toBe(n)
      expect(badge.value).toBe(n > 99 ? '99+' : String(n))
    }
  })

  it('does not display the other tab’s count during a switch or after a late response', async () => {
    const { refresh, sourceTotal } = setup()
    const pending = Promise.withResolvers<ReturnType<typeof page>>()
    await refresh()
    expect(sourceTotal.value).toBe(3)
    vi.mocked(assetApi.expiring).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(page(99))
    const previous = refresh()
    query.value = { source: 'upload' }
    expect(sourceTotal.value).toBe(0)
    await refresh()
    pending.resolve(page(5))
    expect(await previous).toBeUndefined()
    expect(sourceTotal.value).toBe(99)
    query.value = undefined
    expect(sourceTotal.value).toBe(0)
  })

  it('uses the policy returned with empty counts, follows changes, and clears it on workspace change', async () => {
    const { refresh, policy, clear } = setup()
    const configured = { enabled: true, generated_days: 12, upload_days: 67, compose_days: 83, notice_days: 5 }
    vi.mocked(assetApi.expiring).mockImplementation(async () => ({
      success: true, data: { ...page(0).data, retention_policy: { ...configured } },
    }))
    expect(await refresh()).toBe(0)
    expect(policy.value).toEqual(configured)
    configured.generated_days = 24
    configured.notice_days = 2
    await refresh()
    expect(policy.value).toEqual(configured)
    configured.enabled = false
    await refresh()
    expect(policy.value?.enabled).toBe(false)
    clear()
    expect(policy.value).toBeUndefined()
  })

  it('debounces searches and refreshes the scoped count after saving the last match', async () => {
    const { refresh, total, sourceTotal } = setup()
    await refresh()
    vi.mocked(assetApi.list).mockResolvedValueOnce(page(1)).mockResolvedValueOnce(page(0))
    query.value = { source: 'generated', keyword: 'c' }
    query.value = { source: 'generated', keyword: 'cat', type: 'image', project_id: 0 }
    await vi.advanceTimersByTimeAsync(299)
    expect(assetApi.list).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(assetApi.list).toHaveBeenCalledWith({ ...query.value, retention: 'expiring', page: 1, page_size: 1 })
    expect(total.value).toBe(1)
    await refresh()
    await vi.runAllTimersAsync()
    expect(total.value).toBe(0)
    expect(sourceTotal.value).toBe(3)
  })

  it('ignores late counts from earlier filters or workspaces', async () => {
    const { refresh, total, clear } = setup()
    await refresh()
    const pending = Promise.withResolvers<ReturnType<typeof page>>()
    vi.mocked(assetApi.list).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(page(1))
    query.value = { source: 'generated', type: 'video' }
    await vi.runAllTimersAsync()
    query.value = { source: 'generated', type: 'image' }
    await vi.runAllTimersAsync()
    pending.resolve(page(2))
    await vi.runAllTimersAsync()
    expect(total.value).toBe(1)
    const previous = refresh()
    clear()
    await previous
    expect(total.value).toBe(0)
  })
})

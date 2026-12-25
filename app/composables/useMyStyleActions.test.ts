import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { Style } from '~/types/creative'
import { useMyStyleActions } from './useMyStyleActions'

const api = vi.hoisted(() => ({ submit: vi.fn(), withdraw: vi.fn(), remove: vi.fn() }))
vi.mock('~/api/style', () => ({ default: api }))

function mountActions(status: Style['status'] = 1) {
  const changed = vi.fn()
  const item: Style = { id: 7, status, name: 'Film', cover_url: '', prompt: 'Film', negative: '', category: '', tags: [], kinds: [], uses: 0 }
  const mine = ref([item, { ...item, id: 8 }])
  return { ...useMyStyleActions(mine, changed), mine, item, changed }
}

describe('我的风格管理', () => {
  const toast = vi.fn()
  const confirm = vi.fn()

  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('useToast', () => ({ add: toast }))
    vi.stubGlobal('useConfirm', () => ({ confirm }))
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('投稿请求不可重复触发，接口未返回详情时依然切换到待审核', async () => {
    const { item, mine, toggleSubmission, busyId } = mountActions()
    api.submit.mockResolvedValue({ success: true, data: null })
    await Promise.all([toggleSubmission(item), toggleSubmission(item)])
    expect(api.submit).toHaveBeenCalledTimes(1)
    expect(mine.value.map(row => row.status)).toEqual([3, 1])
    expect(busyId.value).toBe(0)
  })

  it.each([3, 4] as const)('状态 %i 的风格撤回后变为私有并同步详情', async (status) => {
    const { item, mine, toggleSubmission } = mountActions(status)
    api.withdraw.mockResolvedValue({ success: true, data: { updated_at: 32 } })
    await toggleSubmission(item)
    expect(api.withdraw).toHaveBeenCalledWith(item.id)
    expect(mine.value[0]).toMatchObject({ status: 1, updated_at: 32 })
  })

  it('取消或请求失败时保留风格，只有确认并删除成功后才移除', async () => {
    const { item, mine, onRemove, busyId, changed } = mountActions()
    confirm.mockResolvedValueOnce(false).mockResolvedValue(true)
    api.remove.mockRejectedValueOnce(new Error('failed')).mockResolvedValue({ success: true })
    await onRemove(item)
    expect(api.remove).not.toHaveBeenCalled()
    await onRemove(item)
    expect(mine.value).toHaveLength(2)
    expect(changed).not.toHaveBeenCalled()
    expect(busyId.value).toBe(0)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
    await onRemove(item)
    expect(mine.value.map(row => row.id)).toEqual([8])
    expect(changed).toHaveBeenCalledExactlyOnceWith(item.id, true)
  })
})

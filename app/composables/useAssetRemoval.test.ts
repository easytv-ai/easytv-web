import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, effectScope, onScopeDispose, ref, watch } from 'vue'
import assetApi from '~/api/asset'
import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'
import type { AssetSourceTab } from '~/utils/asset-library'
import { useAssetRemoval } from './useAssetRemoval'

vi.mock('~/api/asset', () => ({ default: { remove: vi.fn() } }))
vi.mock('~/utils/auth-user', () => ({ getUserId: vi.fn() }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: vi.fn() }))

describe('资产列表删除', () => {
  const source = ref<AssetSourceTab | null>('generated')
  const canGenerate = ref(true)
  const confirm = vi.fn()
  const add = vi.fn()
  const submit = vi.mocked(assetApi.remove)
  const item = { id: 12, name: '站台', user_id: 2, team_id: 6 }
  const items = Array.from({ length: 204 }, (_, i) => ({ ...item, id: i + 1 }))
  let scope: ReturnType<typeof effectScope>
  const create = () => scope.run(() => useAssetRemoval(() => source.value))!

  beforeEach(() => {
    scope = effectScope()
    canGenerate.value = true
    source.value = 'generated'
    add.mockReset()
    confirm.mockReset().mockResolvedValue(true)
    submit.mockReset().mockImplementation(async (_scope, ids) => ({
      success: true, message: '', data: { removed: ids, missing: [] },
    }))
    vi.mocked(getUserId).mockReturnValue('2')
    vi.mocked(readWorkspaceTeamId).mockReturnValue(6)
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('onScopeDispose', onScopeDispose)
    vi.stubGlobal('onDeactivated', vi.fn())
    vi.stubGlobal('useAuth', () => ({ user: ref({ id: 2 }) }))
    vi.stubGlobal('useWorkspace', () => ({ teamId: ref(6), canGenerate }))
    vi.stubGlobal('useConfirm', () => ({ confirm }))
    vi.stubGlobal('useToast', () => ({ add }))
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
  })
  afterEach(() => {
    scope.stop()
    vi.unstubAllGlobals()
  })

  it.each([
    ['generated', 'assets.removal.generated', 'assets.removal.recordHint'],
    ['upload', 'assets.removal.upload', 'assets.removal.recordHint'],
    ['library', 'assets.library.unsave', 'assets.library.unsaveHint'],
  ] as const)('在 %s 仅确认并移除当前列表记录', async (tab, title, hint) => {
    source.value = tab
    const { remove } = create()
    expect(await remove([item])).toEqual({ removed: [12], complete: true })
    expect(confirm).toHaveBeenCalledWith({ title, confirmText: title, message: '站台\n' + hint, danger: true })
    expect(submit.mock.calls).toEqual([[tab, [12]]])
  })

  it('已移除来源后再取消收录提醒可能失去最后入口', async () => {
    source.value = 'library'
    await create().remove([{ ...item, source_removed_at: 100 }])
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('assets.lifecycle.lastEntry') }))
  })

  it('未打开列表、查看者、他人素材和其他空间不显示或发起删除', async () => {
    const { remove, removeLabel } = create()
    source.value = null
    expect(removeLabel.value).toBe('')
    await remove([item])
    source.value = 'upload'
    await remove([item, { ...item, user_id: 9 }])
    await remove([{ ...item, team_id: 0 }])
    canGenerate.value = false
    await remove([item])
    expect(confirm).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
  })

  it('取消、重复提交和切换列表后返回都不授权请求', async () => {
    const { remove, removing } = create()
    confirm.mockResolvedValueOnce(false)
    await remove([item])
    const pending = remove([item])
    const duplicate = remove([item])
    expect(confirm).toHaveBeenCalledTimes(2)
    source.value = 'upload'
    source.value = 'generated'
    await Promise.all([pending, duplicate])
    expect(submit).not.toHaveBeenCalled()
    expect(removing.value).toBe(false)
  })

  it('一次确认固定 ID 去重，分批不超过 100 条，丢失项不算成功', async () => {
    submit.mockResolvedValueOnce({
      success: true, message: '', data: { removed: items.slice(1, 100).map(i => i.id), missing: [1] },
    })
    const result = await create().remove([...items, item])
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(submit.mock.calls.map(([_, ids]) => ids.length)).toEqual([100, 100, 4])
    expect(result).toEqual({ removed: items.slice(1).map(i => i.id), complete: false })
  })

  it('断网或响应不完整停止后续批次，不重试或误报成功', async () => {
    const { remove } = create()
    submit.mockRejectedValueOnce(new Error('offline'))
    expect(await remove(items)).toEqual({ removed: [], complete: false })
    submit.mockResolvedValueOnce({ success: true, message: '', data: { removed: [1, 999], missing: [1] } })
    expect(await remove(items)).toEqual({ removed: [], complete: false })
    expect(submit).toHaveBeenCalledTimes(2)
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ color: 'error' }))
  })

  it('批次间其他标签页切换团队，停止提交，不在新列表应用旧结果', async () => {
    submit.mockImplementationOnce(async (_scope, ids) => {
      vi.mocked(readWorkspaceTeamId).mockReturnValue(3)
      return { success: true, message: '', data: { removed: ids, missing: [] } }
    })
    expect(await create().remove(items)).toBeUndefined()
    expect(submit).toHaveBeenCalledTimes(1)
    expect(add).not.toHaveBeenCalled()
  })
})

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
  const item = { id: 12, name: '站台', user_id: 2, team_id: 6, source: 'generated' as const }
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
    expect(await remove([{ ...item, source: tab === 'upload' ? 'upload' : 'generated' }])).toEqual({ removed: [12], complete: true })
    expect(confirm).toHaveBeenCalledWith({ title, confirmText: title, message: '站台\n' + hint, danger: true })
    expect(submit.mock.calls).toEqual([[tab, [12], tab === 'library' ? [] : [12]]])
  })

  it.each(['generated', 'upload'] as const)('活跃项目的 %s 记录可单删和批量删除，仅授权复核未收录的最后入口', async (tab) => {
    source.value = tab
    const { remove } = create()
    const active = { ...item, source: tab, retention_status: 'project' as const }
    await remove([active])
    await remove([{ ...active, id: 7 }, { ...active, id: 8, library_category: 'scene', retention_status: 'library' }])
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(submit.mock.calls).toEqual([[tab, [12], [12]], [tab, [7, 8], [7]]])
  })

  it.each(['generated', 'upload', 'library'] as const)('回收站保护下不确认也不提交 %s 的移除', async (tab) => {
    source.value = tab
    const { remove } = create()
    await remove([{ ...item, retention_status: 'recovering' }])
    await remove([{ ...item, project_recovering: true, library_category: 'scene' }])
    await remove([{ ...item, project_state: 'trashed', retention_status: 'in_use' }])
    expect(confirm).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ title: 'assets.removal.recovering' }))
  })

  it('多选去重时以最严格的回收站保护为准，仅确认可移除项，并显示跳过数量', async () => {
    await create().remove([item, { ...item, project_recovering: true }, { ...item, id: 13, name: '月台' }])
    expect(submit.mock.calls).toEqual([['generated', [13], [13]]])
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: '月台\nassets.removal.skipped\nassets.removal.recordHint' }))
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ description: 'assets.removal.skipped' }))
  })

  it('取消最后一个收录入口前有引用时仅撤销收录', async () => {
    source.value = 'library'
    await create().remove([{ ...item, source_removed_at: 100, library_category: 'scene', in_use: true }])
    expect(submit.mock.calls).toEqual([['library', [12], []]])
  })

  it('确认时已有引用的记录不授权即时清理，按后端实际入队与保留状态汇报', async () => {
    submit.mockResolvedValueOnce({ success: true, data: { removed: [12, 13], missing: [], kept_ids: [12], queued_ids: [13] } })
    await create().remove([{ ...item, retention_status: 'in_use' }, { ...item, id: 13 }])
    expect(submit.mock.calls).toEqual([['generated', [12, 13], [13]]])
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ description: 'assets.removal.queued assets.removal.kept' }))
  })

  it('已移除来源后再取消收录提醒可能失去最后入口', async () => {
    source.value = 'library'
    await create().remove([{ ...item, source_removed_at: 100, library_category: 'scene' }])
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('assets.lifecycle.lastEntry') }))
    expect(submit.mock.calls).toEqual([['library', [12], [12]]])
  })

  it('确认前固定文件复核范围，其他标签取消收录、重复记录状态不一致时均不扩大授权', async () => {
    const saved = { ...item, id: 3, library_category: 'scene' as 'scene' | '' }
    const pending = create().remove([item, { ...item, library_category: 'scene' }, saved, { ...item, id: 4, source: 'compose' }])
    saved.library_category = ''
    await pending
    expect(submit.mock.calls).toEqual([['generated', [12, 3, 4], [4]]])
  })

  it('取消收录仅复核已移除来源的普通文件，保留加工文件、项目副本及缺少时间的记录', async () => {
    source.value = 'library'
    const saved = { ...item, library_category: 'scene' as const, source_removed_at: 100 }
    await create().remove([
      saved, { ...saved, id: 2, source: 'media' }, { ...saved, id: 3, purpose: 'project' },
      { ...saved, id: 4, source_removed_at: undefined }, { ...saved, id: 5, source_removed_at: 0 },
      { ...saved, id: 6, source: 'import' }, { ...saved, id: 7, purpose: 'auxiliary' },
    ])
    expect(submit.mock.calls).toEqual([['library', [12, 2, 3, 4, 5, 6, 7], [12, 6]]])
  })

  it('分批时文件授权只覆盖当前批，某批暂停仍报告已移除记录和暂停提示', async () => {
    submit.mockImplementationOnce(async (_, ids) => ({ success: true, data: { removed: ids, missing: [], files_paused: true } }))
    await create().remove(items)
    for (const [, batch, purgeIds] of submit.mock.calls)
      expect(purgeIds).toEqual(batch)
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ title: 'assets.removal.deleted', description: 'assets.removal.filesPaused' }))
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

  it.each([
    ['generated', 'compose'],
    ['upload', 'import'],
  ] as const)('%s 含衍生来源、已收录、引用、回收中和过期的混合记录，按实际结果提示', async (tab, derived) => {
    source.value = tab
    const t = vi.fn((key: string, counts?: Record<string, number>) => counts ? key + JSON.stringify(counts) : key)
    vi.stubGlobal('useI18n', () => ({ t }))
    submit.mockResolvedValueOnce({ success: true, data: {
      removed: [1, 2, 3], missing: [5], queued_ids: [1], kept_ids: [2, 3], files_paused: true,
    } })
    const row = { ...item, source: derived }
    const result = await create().remove([
      { ...row, id: 1, retention_status: 'project' }, { ...row, id: 2, library_category: 'scene' },
      { ...row, id: 3, in_use: true }, { ...row, id: 4, project_recovering: true },
      { ...row, id: 5, retention_status: 'expired' },
    ])
    expect(submit.mock.calls).toEqual([[tab, [1, 2, 3, 5], [1]]])
    expect(result).toEqual({ complete: false, removed: [1, 2, 3] })
    expect(confirm.mock.calls[0]?.[0].message).toContain('已选择 {n} 项{"n":4}')
    expect(add).toHaveBeenCalledWith({
      title: 'assets.removal.partial{"done":3,"total":4}',
      description: 'assets.removal.skipped{"n":1} assets.removal.queued{"n":1} assets.removal.kept{"n":2} assets.removal.filesPaused',
      duration: 8000, color: 'error',
    })
  })

  it('前一批成功后一批断网，只汇报已核实的结果，保留上批的文件提示', async () => {
    const done = items.slice(0, 100).map(row => row.id)
    submit.mockResolvedValueOnce({ success: true, data: { removed: done, missing: [], kept_ids: done } })
      .mockRejectedValueOnce(new Error('offline'))
    const ui = create()
    expect(await ui.remove(items)).toEqual({ complete: false, removed: done })
    expect(submit).toHaveBeenCalledTimes(2)
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ color: 'error', description: '删除失败 assets.removal.kept' }))
    expect(ui.removing.value).toBe(false)
  })

  it('确认过程中账号变化、编辑权限撤回后恢复或页面退场，不再提交', async () => {
    const { remove } = create()
    const account = remove([item])
    vi.mocked(getUserId).mockReturnValue('8')
    await account
    vi.mocked(getUserId).mockReturnValue('2')
    const permission = remove([item])
    canGenerate.value = false
    canGenerate.value = true
    await permission
    const closed = remove([item])
    scope.stop()
    await closed
    expect(confirm).toHaveBeenCalledTimes(3)
    expect(submit).not.toHaveBeenCalled()
    expect(add).not.toHaveBeenCalled()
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

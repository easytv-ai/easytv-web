import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, onScopeDispose, ref, watch } from 'vue'
import assetApi, { type CleanupDays, type CleanupItem } from '~/api/asset'
import { useAssetCleanup } from './useAssetCleanup'

vi.mock('vue', async original => ({ ...await original<typeof import('vue')>(), onDeactivated: vi.fn() }))
vi.mock('~/api/http', () => ({ default: {} }))
vi.mock('~/utils/auth-user', () => ({ getUserId: () => '2' }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: () => 6 }))

function item(id: number): CleanupItem {
  return { id, name: 'Clip', type: 'video', source: 'generated', created_at: 100, size: 200, filters: ['unassigned', 'archived'] }
}
function page(items: CleanupItem[], cursor = 0, policy?: CleanupDays) {
  return { success: true, data: { items, next_before_id: cursor, retention_policy: policy } }
}

describe('资产清理', () => {
  let scope: ReturnType<typeof effectScope>
  const teamId = ref(6)
  const refresh = vi.fn()
  const toast = vi.fn()
  const translate = vi.fn((key: string) => key)
  const create = () => scope.run(() => useAssetCleanup(refresh))!

  beforeEach(() => {
    scope = effectScope()
    teamId.value = 6
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('onDeactivated', vi.fn())
    vi.stubGlobal('onScopeDispose', onScopeDispose)
    vi.stubGlobal('useAuth', () => ({ user: ref({ id: 2 }) }))
    vi.stubGlobal('useWorkspace', () => ({ teamId, canGenerate: ref(true) }))
    vi.stubGlobal('useToast', () => ({ add: toast }))
    vi.stubGlobal('useI18n', () => ({ t: translate }))
    vi.spyOn(assetApi, 'cleanup').mockImplementation(async (_, ids) => ({ success: true, data: { removed: ids, missing: [] } }))
    vi.spyOn(assetApi, 'previewCleanup').mockResolvedValue(page([item(1)]))
  })
  afterEach(() => {
    scope.stop()
    vi.restoreAllMocks()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('跳过受保护空页，跨类去重并保留手动排除，确认后才提交', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValueOnce(page([], 10)).mockResolvedValueOnce(page([item(8), item(7)]))
    const ui = create()
    await ui.preview()
    expect(vi.mocked(assetApi.previewCleanup).mock.calls).toEqual([[0], [10]])
    expect(ui.selected.value).toHaveLength(0)
    ui.filters.value = ['unassigned', 'archived']
    expect(ui.selected.value).toHaveLength(0)
    ui.toggleAll()
    expect(ui.bytes.value).toBe(400)
    ui.chosen.value.delete(7)
    await ui.submit()
    expect(assetApi.cleanup).not.toHaveBeenCalled()
    ui.check()
    await ui.submit()
    expect(assetApi.cleanup).toHaveBeenCalledWith(['unassigned', 'archived'], [8])
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('闲置说明随每次预览刷新，保留期不同时分别展示各来源天数', async () => {
    vi.mocked(assetApi.previewCleanup)
      .mockResolvedValueOnce(page([], 0, { generated_days: 12, upload_days: 12, compose_days: 12 }))
      .mockResolvedValueOnce(page([], 0, { generated_days: 8, upload_days: 26, compose_days: 101 }))
    const ui = create()
    await ui.preview()
    expect(ui.idleHint.value).toBe('assets.cleanup.idleDays')
    expect(translate).toHaveBeenCalledWith('assets.cleanup.idleDays', { days: 12 })
    await ui.preview()
    expect(ui.idleHint.value).toBe('assets.cleanup.idleBySource')
    expect(translate).toHaveBeenCalledWith('assets.cleanup.idleBySource', { generated: 8, upload: 26, compose: 101 })
    ui.reset()
    expect(ui.idleHint.value).toBe('')
  })

  it('预览翻页时期限改变，阻止提交混用新旧标准的清单', async () => {
    const policy = { generated_days: 15, upload_days: 20, compose_days: 40 }
    vi.mocked(assetApi.previewCleanup)
      .mockResolvedValueOnce(page([item(7)], 7, policy))
      .mockResolvedValueOnce(page([item(6)], 0, { ...policy, upload_days: 30 }))
    const ui = create()
    await ui.preview()
    expect(ui.failed.value).toBe(true)
    expect(ui.counts.value.every(row => row.count === 0)).toBe(true)
  })

  it('仅命中长期未使用的记录可在核对后清理，无需同时满足未关联或归档', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValueOnce(page([{ ...item(8), filters: ['unused'] }, item(7)]))
    const ui = create()
    await ui.preview()
    ui.filters.value = ['unused']
    ui.toggleAll()
    ui.check()
    expect(assetApi.cleanup).not.toHaveBeenCalled()
    await ui.submit()
    expect(assetApi.cleanup).toHaveBeenCalledWith(['unused'], [8])
  })

  it('活跃项目独立筛选，明确选择后仅提交已展示的 50 条，加载更多不扩大选择', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValueOnce(page(Array.from({ length: 57 }, (_, i) => ({
      ...item(i + 1), project_state: 'active', project_id: 7, origin_project_name: '场景', filters: ['unused', 'unused_project'],
    }))))
    const ui = create()
    await ui.preview()
    ui.filters.value = ['unused']
    expect(ui.matching.value).toHaveLength(0)
    ui.filters.value = ['unused_project']
    expect(ui.selected.value).toHaveLength(0)
    ui.toggleAll()
    expect(ui.selected.value).toHaveLength(50)
    ui.limit.value += 50
    expect(ui.all.value).toBe(false)
    ui.check()
    await ui.submit()
    const batches = vi.mocked(assetApi.cleanup).mock.calls
    expect(batches.map(([, ids]) => ids.length)).toEqual(Array(10).fill(5))
    expect(batches.every(([keys]) => keys.length === 1 && keys[0] === 'unused_project')).toBe(true)
    expect(batches.flatMap(([, ids]) => ids)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('生成和上传记录按顺序核对，受保护项计入处理进度，末批只提交剩余项', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValueOnce(page([
      ...Array.from({ length: 5 }, (_, i) => item(i + 1)), { ...item(6), source: 'upload' },
    ]))
    const ui = create()
    const first = Promise.withResolvers<Awaited<ReturnType<typeof assetApi.cleanup>>>()
    let processedBeforeLast = 0
    vi.mocked(assetApi.cleanup).mockReturnValueOnce(first.promise)
      .mockImplementationOnce(async (_, ids) => {
        processedBeforeLast = ui.processed.value
        return { success: true, data: { removed: ids, missing: [] } }
      })
    await ui.preview()
    ui.filters.value = ['unassigned']
    ui.toggleAll()
    ui.check()
    const pending = ui.submit()
    expect(ui.processed.value).toBe(0)
    expect(assetApi.cleanup).toHaveBeenCalledOnce()
    first.resolve({ success: true, data: { removed: [1, 2, 3, 4], missing: [5] } })
    await pending
    expect(processedBeforeLast).toBe(5)
    expect(assetApi.cleanup).toHaveBeenLastCalledWith(['unassigned'], [6])
    expect(translate).toHaveBeenCalledWith('assets.removal.partial', { done: 5, total: 6 })
    expect(ui.processed.value).toBe(0)
  })

  it('筛选后切换空间再返回，旧确认失效', async () => {
    const ui = create()
    await ui.preview()
    ui.filters.value = ['archived']
    ui.toggleAll()
    ui.check()
    teamId.value = 8
    teamId.value = 6
    await ui.submit()
    expect(assetApi.cleanup).not.toHaveBeenCalled()
    expect(ui.open.value).toBe(false)
  })

  it('重复游标或中途失败不提供残缺清单', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValue(page([item(7)], 7))
    const ui = create()
    await ui.preview()
    expect(ui.failed.value).toBe(true)
    expect(ui.counts.value.every(row => row.count === 0)).toBe(true)
  })

  it('变更筛选或关闭清单会撤回之前的确认，重新打开不沿用任何勾选', async () => {
    const ui = create()
    await ui.preview()
    ui.filters.value = ['unassigned']
    ui.toggleAll()
    ui.check()
    ui.filters.value.push('archived')
    await ui.submit()
    expect(ui.review.value).toBeUndefined()
    expect(ui.selected.value).toEqual([])
    ui.toggleAll()
    ui.check()
    ui.reset()
    await ui.submit()
    await ui.preview()
    expect(ui.selected.value).toEqual([])
    expect(ui.filters.value).toEqual([])
    expect(assetApi.cleanup).not.toHaveBeenCalled()
  })

  it('关闭后重新预览，迟到的请求不会替换本次清单', async () => {
    const stale = Promise.withResolvers<ReturnType<typeof page>>()
    vi.mocked(assetApi.previewCleanup).mockReturnValueOnce(stale.promise).mockResolvedValueOnce(page([item(5)]))
    const ui = create()
    const pending = ui.preview()
    ui.reset()
    await ui.preview()
    stale.resolve(page([item(99)]))
    await pending
    ui.filters.value = ['archived']
    ui.toggleAll()
    ui.check()
    await ui.submit()
    expect(assetApi.cleanup).toHaveBeenCalledWith(['archived'], [5])
  })

  it.each([
    { ...item(9), size: -1 }, { ...item(9), filters: [] }, item(0), item(0.5),
  ])('预览后续页包含非法数据（%#），禁用整份清单', async (bad) => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValueOnce(page([item(100)], 100)).mockResolvedValueOnce(page([bad]))
    const ui = create()
    await ui.preview()
    ui.filters.value = ['unassigned']
    ui.toggleAll()
    ui.check()
    await ui.submit()
    expect(ui.failed.value).toBe(true)
    expect(ui.visible.value).toEqual([])
    expect(assetApi.cleanup).not.toHaveBeenCalled()
  })

  it('执行时部分记录已受保护，提示入队、保留及未移除项，并刷新列表', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValueOnce(page([item(8), item(7), item(6)]))
    vi.mocked(assetApi.cleanup).mockResolvedValueOnce({ success: true, data: {
      removed: [8, 7], missing: [6], queued_ids: [8], kept_ids: [7], files_paused: true,
    } })
    const ui = create()
    await ui.preview()
    ui.filters.value = ['archived']
    ui.toggleAll()
    ui.check()
    await ui.submit()
    expect(toast).toHaveBeenCalledWith({
      title: 'assets.removal.partial', color: 'error', duration: 8000,
      description: 'assets.removal.queued assets.removal.kept assets.removal.filesPaused',
    })
    expect(refresh).toHaveBeenCalledOnce()
    expect(ui.open.value).toBe(false)
  })

  it('提交期间切换空间停止剩余批次，旧结果不能触发新空间的提示和刷新', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValueOnce(page(Array.from({ length: 101 }, (_, i) => item(i + 1))))
    vi.mocked(assetApi.cleanup).mockImplementationOnce(async (_, ids) => {
      teamId.value = 3
      return { success: true, data: { removed: ids, missing: [] } }
    })
    const ui = create()
    await ui.preview()
    ui.filters.value = ['unassigned']
    ui.limit.value = 101
    ui.toggleAll()
    ui.check()
    await ui.submit()
    expect(assetApi.cleanup).toHaveBeenCalledOnce()
    expect(toast).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
    expect(ui.open.value).toBe(false)
    expect(ui.saving.value).toBe(false)
  })

  it('勾选 50 条时避免重复提交，第二批失败后停止并刷新已完成记录', async () => {
    vi.mocked(assetApi.previewCleanup).mockResolvedValue(page(Array.from({ length: 50 }, (_, i) => item(i + 1))))
    vi.mocked(assetApi.cleanup).mockImplementationOnce(async (_, ids) => ({ success: true, data: { removed: ids, missing: [], files_paused: true } }))
      .mockRejectedValueOnce(new Error('offline'))
    const ui = create()
    await ui.preview()
    ui.filters.value = ['archived']
    ui.toggleAll()
    ui.check()
    await Promise.all([ui.submit(), ui.submit()])
    expect(vi.mocked(assetApi.cleanup).mock.calls.map(([, ids]) => ids.length)).toEqual([5, 5])
    expect(translate).toHaveBeenCalledWith('assets.removal.partial', { done: 5, total: 50 })
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'assets.removal.partial', description: '删除失败 assets.removal.filesPaused' }))
    expect(refresh).toHaveBeenCalledOnce()
  })
})

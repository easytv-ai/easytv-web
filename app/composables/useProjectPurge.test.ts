import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import projectApi, { type ProjectPurgePreview } from '~/api/project'
import type { Project } from '~/types/creative'
import { useProjectPurge } from './useProjectPurge'

vi.mock('vue', async (original) => ({ ...await original<typeof import('vue')>(), onDeactivated: vi.fn() }))
vi.mock('~/api/project', () => ({ default: { purgePreview: vi.fn(), purge: vi.fn(), trash: vi.fn() } }))
vi.mock('./useStudioRemovalScope', () => ({ useStudioRemovalScope: () => () => ({ valid: () => true, owns: () => true }) }))

const preview = vi.mocked(projectApi.purgePreview)
const purge = vi.mocked(projectApi.purge)
const trash = vi.mocked(projectApi.trash)
const toast = vi.fn()
const teamId = ref(0)
const isTeamAdmin = ref(false)
const locale = ref('zh')
const data: ProjectPurgePreview = {
  total: 3, library: 1, in_use: 1, unused: 1, canvases: 1, blocked: false, revision: 'original',
}

function setup(ids = [1]) {
  const selected = ref(ids)
  const items = ref(ids.map(id => ({ id, name: String(id) } as Project)))
  const remove = vi.fn()
  const reload = vi.fn().mockResolvedValue(true)
  const scope = effectScope()
  const ui = scope.run(() => useProjectPurge({ active: () => true, items, selected, remove, reload }))!
  return { ...ui, items, selected, remove, reload, scope }
}

describe('项目永久删除确认', () => {
  beforeEach(() => {
    teamId.value = 0
    isTeamAdmin.value = false
    locale.value = 'zh'
    vi.stubGlobal('useAuth', () => ({ user: ref({ id: 7 }) }))
    vi.stubGlobal('useWorkspace', () => ({ teamId, canGenerate: ref(true), isTeamAdmin }))
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key, locale }))
    vi.stubGlobal('useToast', () => ({ add: toast.mockReset() }))
    preview.mockReset().mockResolvedValue({ success: true, data })
    purge.mockReset().mockResolvedValue({ success: true })
    trash.mockReset()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('清空前获取所有分页并重新预览，默认保留记录', async () => {
    const ui = setup([])
    trash.mockResolvedValueOnce({ success: true, data: { items: [{ id: 1 } as Project], total: 2 } })
      .mockResolvedValueOnce({ success: true, data: { items: [{ id: 2 } as Project], total: 2 } })
    await ui.check(true)
    expect(trash.mock.calls).toEqual([[{ page: 1, page_size: 100 }], [{ page: 2, page_size: 100 }]])
    expect(ui.clearingAll.value).toBe(true)
    expect(preview.mock.calls).toEqual([[1], [2]])
    expect(purge).not.toHaveBeenCalled()
    await ui.submit()
    expect(purge.mock.calls).toEqual([[1, 'original', false], [2, 'original', false]])
    expect(ui.clearingAll.value).toBe(false)
    ui.scope.stop()
  })

  it('清空时明确勾选才移除符合条件的记录，不沿用上次的选择', async () => {
    const ui = setup([])
    const items = [{ id: 1 }, { id: 2 }] as Project[]
    trash.mockResolvedValue({ success: true, data: { items, total: items.length } })
    preview.mockResolvedValueOnce({ success: true, data: { ...data, unused: 0, in_use: 2 } })
      .mockResolvedValueOnce({ success: true, data: { ...data, files_paused: true } })
    await ui.check(true)
    expect(ui.unused.value).toBe(1)
    expect(ui.filesPaused.value).toBe(true)
    expect(ui.removeUnused.value).toBe(false)
    ui.removeUnused.value = true
    await ui.submit()
    expect(purge.mock.calls).toEqual([[1, 'original', false], [2, 'original', true]])
    await ui.check(true)
    expect(ui.filesPaused.value).toBe(false)
    expect(ui.removeUnused.value).toBe(false)
    ui.scope.stop()
  })

  it('没有合格记录或项目被阻止时不显示文件清理暂停提示', async () => {
    const ui = setup([1, 2, 3])
    preview.mockResolvedValueOnce({ success: true, data: { ...data, files_paused: true, unused: 0, in_use: 2 } })
      .mockResolvedValueOnce({ success: true, data: { ...data, files_paused: true, blocked: true } })
    await ui.check()
    expect(ui.filesPaused.value).toBe(false)
    expect(ui.unused.value).toBe(1)
    ui.scope.stop()
  })

  it('清空时分页重复、列表变化、请求失败均不提交', async () => {
    const ui = setup([])
    const page = { items: [{ id: 1 } as Project], total: 2 }
    for (const second of [{ success: true, data: page }, { success: true, data: { ...page, total: 1 } }, { success: false }]) {
      trash.mockResolvedValueOnce({ success: true, data: page }).mockResolvedValueOnce(second)
      await ui.check(true)
      await ui.submit()
      expect(ui.pending.value).toBe(false)
    }
    expect(preview).not.toHaveBeenCalled()
    expect(purge).not.toHaveBeenCalled()
    ui.scope.stop()
  })

  it('兼容无剧本数量的旧预览，默认只删项目，重复点击不重复提交', async () => {
    const ui = setup()
    await ui.check()
    expect(purge).not.toHaveBeenCalled()
    expect(ui.removeUnused.value).toBe(false)
    await Promise.all([ui.submit(), ui.submit()])
    expect(purge.mock.calls).toEqual([[1, 'original', false]])
    expect(ui.remove).toHaveBeenCalledWith(1)
    expect(ui.reload).toHaveBeenCalledTimes(1)
    expect(ui.pending.value).toBe(false)
    ui.scope.stop()
  })

  it('部分阻塞时必须明确跳过，清理记录也要单独同意，仅对有可移除记录的项目提交', async () => {
    const ui = setup([1, 2, 3])
    preview.mockResolvedValueOnce({ success: true, data: { ...data, screenplays: 10 } })
      .mockResolvedValueOnce({ success: true, data: { ...data, blocked: true, reason_code: 'active_task' } })
      .mockResolvedValueOnce({ success: true, data: { ...data, revision: 'third', in_use: 2, unused: 0 } })
    await ui.check()
    expect(ui.rows.value[0]?.info?.screenplays).toBe(10)
    expect(ui.rows.value[1]?.error).toBe('projects.purge.activeTask')
    expect(ui.skipped.value).toBe(1)
    expect(ui.unused.value).toBe(1)
    ui.removeUnused.value = true
    await ui.submit()
    expect(purge).not.toHaveBeenCalled()
    ui.allowPartial.value = true
    await ui.submit()
    expect(purge.mock.calls).toEqual([[1, 'original', true], [3, 'third', false]])
    expect(ui.remove.mock.calls).toEqual([[1], [3]])
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'projects.purge.skipped' }))
    ui.scope.stop()
  })

  it('异常、无版本或未核实的预览不可提交，兼容旧版的暂停提示', async () => {
    const ui = setup([1, 2, 3, 4])
    locale.value = 'en'
    preview.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ success: true, data: { ...data, revision: '' } })
      .mockResolvedValueOnce({ success: true, data: { ...data, blocked: true, reason: '资产保护期间暂停彻底删除，原有数据已保留' } })
      .mockResolvedValueOnce({ success: true, data: { ...data, unused: 7 } })
    await ui.check()
    expect(ui.skipped.value).toBe(4)
    expect(ui.rows.value[2]?.error).toBe('projects.purge.paused')
    expect(ui.rows.value[0]?.error).toBe('projects.purge.verificationPending')
    ui.allowPartial.value = true
    await ui.submit()
    expect(purge).not.toHaveBeenCalled()
    ui.scope.stop()
  })

  it('重新预览取消两项同意，仅提交最新版本', async () => {
    const ui = setup()
    await ui.check()
    ui.allowPartial.value = true
    ui.removeUnused.value = true
    preview.mockResolvedValueOnce({ success: true, data: { ...data, revision: 'new' } })
    await ui.check()
    expect(ui.allowPartial.value).toBe(false)
    expect(ui.removeUnused.value).toBe(false)
    await ui.submit()
    expect(purge.mock.calls).toEqual([[1, 'new', false]])
    ui.scope.stop()
  })

  it('关闭、刷新列表、切换空间或页面退场使预览失效', async () => {
    const ui = setup()
    const checking = ui.check()
    ui.reset()
    await checking
    expect(ui.pending.value).toBe(false)
    await ui.check()
    ui.selected.value = []
    await ui.submit()
    ui.selected.value = [1]
    await ui.check()
    teamId.value = 3
    await ui.submit()
    await ui.check()
    ui.scope.stop()
    await ui.submit()
    expect(purge).not.toHaveBeenCalled()
  })

  it.each([
    ['purge_paused', 'paused'], ['active_task', 'activeTask'], ['recovery_conflict', 'recoveryConflict'],
    ['linked_content', 'linkedContent'], ['ownership', 'ownership'], ['locked_timeline', 'lockedTimeline'],
    ['verification_pending', 'verificationPending'], ['unknown', 'verificationPending'],
  ])('预览被 %s 阻止，使用对应原因且不可强行提交', async (reason, key) => {
    locale.value = 'en'
    const ui = setup()
    preview.mockResolvedValueOnce({ success: true, data: { ...data, blocked: true, reason_code: reason, reason: '服务端中文提示' } })
    await ui.check()
    expect(ui.rows.value[0]?.error).toBe('projects.purge.' + key)
    ui.allowPartial.value = true
    ui.removeUnused.value = true
    await ui.submit()
    expect(purge).not.toHaveBeenCalled()
    ui.scope.stop()
  })

  it('团队管理员仅能显式处理队友项目，预览必须排除队友的文件', async () => {
    teamId.value = 7
    isTeamAdmin.value = true
    const ui = setup([1, 2])
    const shared = { id: 2, name: '场景', team_id: 7, team_shared: true, can_delete: true, owner_nickname: '小夏' } as Project
    ui.items.value = [{ id: 1, name: '分镜', team_id: 7 } as Project, shared]
    await ui.check()
    expect(ui.rows.value[1]).toMatchObject({ name: '场景 · 小夏', error: 'projects.purge.verificationPending' })
    expect(ui.canConfirm.value).toBe(false)
    preview.mockResolvedValueOnce({ success: true, data })
      .mockResolvedValueOnce({ success: true, data: { ...data, revision: 'shared', unused: 0, in_use: 2 } })
    await ui.check()
    ui.removeUnused.value = true
    await ui.submit()
    expect(purge.mock.calls).toEqual([[1, 'original', true], [2, 'shared', false]])
    trash.mockResolvedValueOnce({ success: true, data: { items: [shared], total: 1 } })
    await ui.check(true)
    await ui.submit()
    expect(purge).toHaveBeenCalledTimes(2)
    expect(ui.pending.value).toBe(false)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'common.shared.purgeReload' }))
    ui.scope.stop()
  })

  it('团队管理员失去权限后重新获得也要重新预览；普通成员不可选中队友项目', async () => {
    teamId.value = 7
    const ui = setup()
    ui.items.value = [{ id: 1, name: '场景', team_id: 7, team_shared: true, can_delete: true } as Project]
    await ui.check()
    expect(preview).not.toHaveBeenCalled()
    isTeamAdmin.value = true
    preview.mockResolvedValue({ success: true, data: { ...data, unused: 0, in_use: 2 } })
    await ui.check()
    expect(ui.canConfirm.value).toBe(true)
    isTeamAdmin.value = false
    isTeamAdmin.value = true
    await ui.submit()
    expect(purge).not.toHaveBeenCalled()
    ui.scope.stop()
  })

  it('部分项目已处理但下一项执行时被阻止，仅移除成功项并提示阻止原因', async () => {
    locale.value = 'en'
    const ui = setup([1, 2, 3])
    await ui.check()
    purge.mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false, data: { reason: 'project_purge_blocked', reason_code: 'active_task' } })
    await ui.submit()
    expect(purge.mock.calls).toEqual([[1, 'original', false], [2, 'original', false]])
    expect(ui.remove.mock.calls).toEqual([[1]])
    expect(ui.reload).toHaveBeenCalledOnce()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: '2 · projects.purge.activeTask', color: 'error' }))
    ui.scope.stop()
  })

  it('版本冲突后中止剩余批次，刷新列表，不沿用之前的确认', async () => {
    const ui = setup([1, 2])
    await ui.check()
    purge.mockResolvedValueOnce({ success: false, data: { reason: 'project_purge_changed' } })
    await ui.submit()
    await ui.submit()
    expect(purge.mock.calls).toEqual([[1, 'original', false]])
    expect(ui.remove).not.toHaveBeenCalled()
    expect(ui.reload).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ color: 'error', description: '1 · common.shared.purgeReload' }))
    ui.scope.stop()
  })
})

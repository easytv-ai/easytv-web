import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'
import { useProjectTrash } from './useProjectTrash'

vi.mock('vue', async original => ({ ...await original<typeof import('vue')>(), onDeactivated: vi.fn() }))
vi.mock('~/api/project', () => ({ default: { remove: vi.fn() } }))
vi.mock('~/components/studio/StudioProjectTrashModal.vue', () => ({ default: {} }))
vi.mock('./useStudioRemovalScope', () => ({ useStudioRemovalScope: () => () => ({ valid: () => active }) }))

let active = true
const open = vi.fn()
const remove = vi.mocked(projectApi.remove)
const teamId = ref(0)
const user = ref({ id: 9 })
const project = { id: 1, name: 'Draft', user_id: 9 } as Project
const stored = new Map<string, string>()

describe('项目回收选项', () => {
  beforeEach(() => {
    active = true
    stored.clear()
    teamId.value = 0
    user.value = { id: 9 }
    vi.stubGlobal('useAuth', () => ({ user }))
    vi.stubGlobal('useWorkspace', () => ({ teamId, canGenerate: ref(true) }))
    vi.stubGlobal('useOverlay', () => ({ create: () => ({ open, close: vi.fn() }) }))
    vi.stubGlobal('useRoute', () => ({ fullPath: '/projects' }))
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
    vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
    vi.stubGlobal('localStorage', { getItem: stored.get.bind(stored), setItem: stored.set.bind(stored), removeItem: stored.delete.bind(stored) })
    open.mockReset().mockReturnValue({ result: Promise.resolve({ trashAssets: true, remember: true }) })
    remove.mockReset().mockResolvedValue({ success: true })
  })

  afterEach(() => { vi.unstubAllGlobals() })

  it('偏好只对当前账号和空间预选，取消记住后恢复默认值', async () => {
    const scope = effectScope()
    const { trashProject } = scope.run(() => useProjectTrash())!
    await trashProject(project)
    await trashProject(project)
    teamId.value = 2
    await trashProject({ ...project, team_id: 2 })
    teamId.value = 0
    user.value = { id: 12 }
    await trashProject({ ...project, user_id: 12 })
    user.value = { id: 9 }
    open.mockReturnValueOnce({ result: Promise.resolve({ trashAssets: false, remember: false }) })
    await trashProject(project)
    await trashProject(project)
    expect(open.mock.calls.map(([props]) => props.preferred)).toEqual([undefined, 'trash', undefined, undefined, 'trash', undefined])
    expect(remove.mock.calls[4]).toEqual([1, false])
    scope.stop()
  })

  it('记住保留素材仍须逐次确认，取消和断网不覆盖已保存的偏好', async () => {
    const scope = effectScope()
    const { trashProject } = scope.run(() => useProjectTrash())!
    open.mockReturnValueOnce({ result: Promise.resolve({ trashAssets: false, remember: true }) })
      .mockReturnValueOnce({ result: Promise.resolve(undefined) })
    expect(await trashProject(project)).toBe(true)
    expect(await trashProject(project)).toBe(false)
    remove.mockRejectedValueOnce(new Error('offline'))
    expect(await trashProject(project)).toBe(false)
    expect(await trashProject(project)).toBe(true)
    expect(open.mock.calls.map(([props]) => props.preferred)).toEqual([undefined, 'keep', 'keep', 'keep'])
    expect(remove.mock.calls).toEqual([[1, false], [1, true], [1, true]])
    scope.stop()
  })

  it('偏好存储无法读写时采用默认选项，删除仍以弹窗确认为准', async () => {
    const scope = effectScope()
    const blocked = () => { throw new Error('storage unavailable') }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked })
    const { trashProject } = scope.run(() => useProjectTrash())!
    expect(await trashProject(project)).toBe(true)
    expect(open.mock.calls[0]?.[0].preferred).toBeUndefined()
    expect(remove.mock.calls).toEqual([[1, true]])
    scope.stop()
  })

  it('取消、失效、错空间和无权删除时不发出删除；失败不记住', async () => {
    const scope = effectScope()
    const { trashProject } = scope.run(() => useProjectTrash())!
    open.mockReturnValueOnce({ result: Promise.resolve(undefined) })
    expect(await trashProject(project)).toBe(false)
    expect(await trashProject({ ...project, can_delete: false })).toBe(false)
    expect(await trashProject({ ...project, team_id: 1 })).toBe(false)
    const stale = trashProject(project)
    active = false
    expect(await stale).toBe(false)
    expect(remove).not.toHaveBeenCalled()
    active = true
    remove.mockResolvedValueOnce({ success: false })
    const attempt = trashProject(project)
    expect(await trashProject(project)).toBe(false)
    expect(await attempt).toBe(false)
    expect(remove).toHaveBeenCalledTimes(1)
    expect(stored.size).toBe(0)
    scope.stop()
  })
})

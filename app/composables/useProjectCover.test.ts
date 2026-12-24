import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, onScopeDispose, ref, watch } from 'vue'
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'
import { useProjectCover } from './useProjectCover'

vi.mock('vue', async original => ({ ...await original<typeof import('vue')>(), onDeactivated: vi.fn() }))
vi.mock('~/api/project', () => ({ default: { update: vi.fn() } }))
vi.mock('~/utils/auth-user', () => ({ getUserId: () => '9' }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: () => teamId.value }))

const teamId = ref(0)
const canGenerate = ref(true)
const update = vi.mocked(projectApi.update)
const item = { id: 2, user_id: 9, cover_url: '/old', permission: 'owner' } as Project
let scope: ReturnType<typeof effectScope>

describe('项目封面', () => {
  beforeEach(() => {
    scope = effectScope()
    teamId.value = 0
    canGenerate.value = true
    const changed = ref(null)
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('onDeactivated', vi.fn())
    vi.stubGlobal('onScopeDispose', onScopeDispose)
    vi.stubGlobal('useState', () => changed)
    vi.stubGlobal('useAuth', () => ({ user: ref({ id: 9 }) }))
    vi.stubGlobal('useWorkspace', () => ({ teamId, canGenerate }))
    vi.stubGlobal('useRoute', () => ({ fullPath: '/projects' }))
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
    vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
    update.mockReset().mockResolvedValue({ success: true })
  })
  afterEach(() => {
    scope.stop()
    vi.unstubAllGlobals()
  })

  it('失败保留原图和选择，重试成功只同步同一项目的封面', async () => {
    const list = ref([{ ...item }])
    const sidebar = ref([{ ...item }, { ...item, id: 3 }])
    const editor = scope.run(() => useProjectCover(list))!
    scope.run(() => useProjectCover(sidebar))
    editor.coverTarget.value = list.value[0]!
    update.mockRejectedValueOnce(new Error('offline'))
    await editor.saveCover('/upload/new.png')
    expect(editor.coverTarget.value?.cover_url).toBe('/old')
    expect(sidebar.value[0]?.cover_url).toBe('/old')
    await editor.saveCover('/upload/new.png')
    expect(update).toHaveBeenLastCalledWith(2, { cover_url: '/upload/new.png' })
    expect(editor.coverTarget.value).toBeNull()
    expect(list.value[0]?.cover_url).toBe('/upload/new.png')
    expect(sidebar.value.map(row => row.cover_url)).toEqual(['/upload/new.png', '/old'])
  })

  it('只有当前空间有写权限的作者可以更换封面', async () => {
    const editor = scope.run(() => useProjectCover(ref([item])))!
    expect(editor.canChangeCover(item)).toBe(true)
    expect(editor.canChangeCover({ ...item, permission: 'editor' })).toBe(false)
    expect(editor.canChangeCover({ ...item, user_id: 10 })).toBe(false)
    editor.coverTarget.value = item
    teamId.value = 7
    await editor.saveCover('/new')
    expect(update).not.toHaveBeenCalled()
    expect(editor.coverTarget.value).toBeNull()
    expect(editor.canChangeCover({ ...item, team_id: 7 })).toBe(true)
    canGenerate.value = false
    expect(editor.canChangeCover({ ...item, team_id: 7 })).toBe(false)
  })
})

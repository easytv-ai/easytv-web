import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'
import { useStudioRemovalScope } from './useStudioRemovalScope'

vi.mock('~/utils/auth-user', () => ({ getUserId: vi.fn() }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: vi.fn() }))

describe('回收站彻底删除的作用域', () => {
  const user = ref({ id: 2 })
  const teamId = ref(4)
  const canGenerate = ref(true)
  const deactivate = vi.fn()

  beforeEach(() => {
    teamId.value = 4
    canGenerate.value = true
    vi.mocked(getUserId).mockReturnValue('2')
    vi.mocked(readWorkspaceTeamId).mockReturnValue(4)
    vi.stubGlobal('useAuth', () => ({ user }))
    vi.stubGlobal('useWorkspace', () => ({ teamId, canGenerate }))
    vi.stubGlobal('onDeactivated', deactivate.mockReset())
    vi.stubGlobal('onScopeDispose', vi.fn())
    vi.stubGlobal('watch', vi.fn())
  })

  afterEach(() => { vi.unstubAllGlobals() })

  it('只接受本人在当前空间的条目，查看者不允许提交', () => {
    const scope = useStudioRemovalScope(() => true)()
    expect(scope.valid()).toBe(true)
    expect(scope.owns({ user_id: 2, team_id: 4 })).toBe(true)
    expect(scope.owns({ user_id: 8, team_id: 4 })).toBe(false)
    expect(scope.owns({ user_id: 2 })).toBe(false)
    canGenerate.value = false
    expect(scope.valid()).toBe(false)
  })

  it('其他标签页更换账号或空间后不再提交', () => {
    const capture = useStudioRemovalScope(() => true)
    const scope = capture()
    vi.mocked(getUserId).mockReturnValue('7')
    expect(scope.valid()).toBe(false)
    vi.mocked(getUserId).mockReturnValue('2')
    vi.mocked(readWorkspaceTeamId).mockReturnValue(0)
    expect(scope.valid()).toBe(false)
    teamId.value = 0
    expect(scope.valid()).toBe(false)
    expect(capture().owns({ user_id: 2 })).toBe(true)
  })

  it('页面停用后不能继续之前的确认', () => {
    const capture = useStudioRemovalScope(() => true)
    const scope = capture()
    deactivate.mock.calls[0]![0]()
    expect(scope.valid()).toBe(false)
    expect(capture().valid()).toBe(true)
  })
})

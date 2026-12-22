import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'
import { useAssetWorkspace } from './useAssetWorkspace'

vi.mock('vue', async original => ({
  ...await original<typeof import('vue')>(),
  onMounted: (run: () => void) => run(),
  onBeforeUnmount: vi.fn(),
}))
vi.mock('~/utils/auth-user', () => ({ AUTH_USER_STORAGE_KEY: 'account', getUserId: vi.fn() }))
vi.mock('~/utils/workspace', () => ({ WORKSPACE_STORAGE_KEY: 'team', readWorkspaceTeamId: vi.fn() }))

describe('跨标签的资产空间校验', () => {
  let scope: ReturnType<typeof effectScope>
  const teamId = ref(6)
  const user = ref({ id: 2 })
  const visible = vi.fn()
  const changed = (key: string) => window.dispatchEvent(Object.assign(new Event('storage'), { key }))

  beforeEach(() => {
    scope = effectScope()
    teamId.value = 6
    user.value = { id: 2 }
    vi.stubGlobal('useAuth', () => ({ user }))
    vi.stubGlobal('useWorkspace', () => ({ teamId }))
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
    vi.mocked(getUserId).mockReturnValue('2')
    vi.mocked(readWorkspaceTeamId).mockReturnValue(6)
    visible.mockReset()
  })
  afterEach(() => {
    scope.stop()
    vi.unstubAllGlobals()
  })

  it('原标签不混用其他空间的请求；切回后可继续访问，并在重新可见时刷新', () => {
    const guard = scope.run(() => useAssetWorkspace({ onVisible: visible }))!
    vi.mocked(readWorkspaceTeamId).mockReturnValue(7)
    changed('team')
    expect(guard.changed.value).toBe(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(visible).not.toHaveBeenCalled()
    vi.mocked(readWorkspaceTeamId).mockReturnValue(6)
    changed('team')
    expect(guard.changed.value).toBe(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(visible).toHaveBeenCalledOnce()
    vi.mocked(getUserId).mockReturnValue('8')
    // 事件尚未送达时，发请求前仍需再核验。
    expect(guard.check()).toBe(false)
    changed('account')
    expect(guard.changed.value).toBe(true)
  })

  it('画布固定首次打开的空间，当前页面同步到新团队或账号也不能误保存', () => {
    const canvas = scope.run(() => useAssetWorkspace({ pin: true }))!
    expect(canvas.check()).toBe(true)
    vi.mocked(readWorkspaceTeamId).mockReturnValue(8)
    teamId.value = 8
    expect(canvas.check()).toBe(false)
    vi.mocked(readWorkspaceTeamId).mockReturnValue(6)
    teamId.value = 6
    expect(canvas.check()).toBe(true)
    vi.mocked(getUserId).mockReturnValue('3')
    user.value = { id: 3 }
    expect(canvas.check()).toBe(false)
    vi.mocked(getUserId).mockReturnValue('2')
    user.value = { id: 2 }
    expect(canvas.check()).toBe(true)
  })
})

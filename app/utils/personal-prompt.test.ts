import { afterEach, describe, expect, it, vi } from 'vitest'
import { personalPromptEntry, personalPromptText } from './personal-prompt'

const scope = vi.hoisted(() => ({ user: '8', team: 0 }))
vi.mock('~/utils/auth-user', () => ({ getUserId: () => scope.user }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: () => scope.team }))

describe('个人提示词带入画布', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    scope.user = '8'
    scope.team = 0
  })

  it('个人空间只传递正文，切换账号、退出登录后不再读取', () => {
    const entry = personalPromptEntry('内容', '确认')
    expect(entry).toEqual({ userId: '8', teamId: 0, text: '内容' })
    expect(personalPromptText(entry)).toBe('内容')
    scope.user = '9'
    expect(personalPromptText(entry)).toBe('')
    scope.user = '-1'
    expect(personalPromptEntry('内容', '确认')).toBeUndefined()
  })

  it('团队画布须确认，取消或切换空间不能带入', () => {
    scope.team = 2
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('window', { confirm })
    expect(personalPromptEntry('内容', '确认')).toBeUndefined()
    expect(confirm).toHaveBeenCalledWith('确认')
    const entry = personalPromptEntry('内容', '确认')
    expect(personalPromptText(entry)).toBe('内容')
    scope.team = 3
    expect(personalPromptText(entry)).toBe('')
  })
})

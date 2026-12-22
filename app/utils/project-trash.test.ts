import { describe, expect, it } from 'vitest'
import type { Project } from '~/types/creative'
import { canManageTrash, projectTrashDays } from './project-trash'

describe('项目回收站的倒计时', () => {
  it('队友项目只允许同团队管理员主动选择，不随清空或全选处理', () => {
    const project = { team_shared: true, can_delete: true, team_id: 9 } as Project
    const owns = () => false
    expect(canManageTrash(project, 9, true, owns, true)).toBe(true)
    expect(canManageTrash(project, 9, true, owns, false)).toBe(false)
    expect(canManageTrash(project, 9, false, owns, true)).toBe(false)
    expect(canManageTrash(project, 4, true, owns, true)).toBe(false)
    expect(canManageTrash({ ...project, can_delete: false }, 9, true, owns, true)).toBe(false)
  })

  const deadline = 1_800_513_262
  const at = deadline * 1000

  it('使用服务端秒级期限，保留不足一天的恢复时间', () => {
    expect(projectTrashDays(deadline, at - 30 * 86_400_000)).toBe(30)
    expect(projectTrashDays(deadline, at - 86_400_001)).toBe(2)
    expect(projectTrashDays(deadline, at - 86_400_000)).toBe(1)
    expect(projectTrashDays(deadline, at - 1)).toBe(1)
  })

  it('到期和逾期均等待系统清理', () => {
    expect(projectTrashDays(deadline, at)).toBe(0)
    expect(projectTrashDays(deadline, at + 86_400_000)).toBe(0)
  })

  it.each([undefined, 0, -1, Number.NaN])('待核验或无效期限 %s 不显示倒计时', (value) => {
    expect(projectTrashDays(value, at)).toBeNull()
  })
})

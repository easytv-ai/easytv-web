import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import http from '~/api/http'
import type { Project } from '~/types/creative'
import { useProjectMove } from './useProjectMove'

vi.mock('~/api/http', () => ({ default: { post: vi.fn() } }))

const post = vi.mocked(http.post)
const confirm = vi.fn()
const notify = vi.fn()
const teamId = ref(0)
const project = { id: 10, name: 'demo', can_move: true } as Project
const result = { movable_count: 2, retained_count: 1, replacement_count: 0, additional_bytes: 1024, can_move: true, revision: 'v1' }
const historyOnly = {
  ...result,
  can_move: false,
  can_copy_current: true,
  replacement_count: 1,
  blockers: [{ kind: 'version', canvas_id: 12, version: 5, reason: 'asset' }],
}

describe('跨空间移动确认', () => {
  beforeEach(() => {
    post.mockReset()
    notify.mockReset()
    confirm.mockReset().mockResolvedValue(true)
    teamId.value = 0
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('useI18n', () => ({ t: (key: string) => key }))
    vi.stubGlobal('useAuth', () => ({ user: ref({ id: 2 }) }))
    vi.stubGlobal('useWorkspace', () => ({ teamId, isTeam: ref(!!teamId.value), teams: ref([{ id: 7, name: 'team' }]) }))
    vi.stubGlobal('useConfirm', () => ({ confirm }))
    vi.stubGlobal('useToast', () => ({ add: notify }))
    for (const hook of ['onActivated', 'onDeactivated', 'onScopeDispose'])
      vi.stubGlobal(hook, vi.fn())
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('变化时先重新读取影响并再次确认，只回传已核实的版本', async () => {
    post.mockResolvedValueOnce({ success: true, data: result })
      .mockResolvedValueOnce({ success: false, data: { reason: 'project_move_changed' } })
      .mockResolvedValueOnce({ success: true, data: { ...result, revision: 'v2' } })
      .mockResolvedValueOnce({ success: true })
    expect(await useProjectMove().moveWithPreview(project)).toBe(true)
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(post.mock.calls).toEqual([
      ['/user/project/10/move-preview', { team_id: 7 }],
      ['/user/project/10/move', { team_id: 7, revision: 'v1' }],
      ['/user/project/10/move-preview', { team_id: 7 }],
      ['/user/project/10/move', { team_id: 7, revision: 'v2' }],
    ])
  })

  it('拒绝移动、缺少版本、存在无法使用的依赖时不发送移动请求', async () => {
    for (const data of [{ ...result, can_move: false }, { ...result, replacement_count: 2 }, { ...result, revision: '' }]) {
      post.mockResolvedValueOnce({ success: true, data })
      expect(await useProjectMove().moveWithPreview(project)).toBe(false)
    }
    expect(confirm).not.toHaveBeenCalled()
    expect(post.mock.calls.every(([url]) => url.endsWith('/move-preview'))).toBe(true)
  })

  it('移回个人空间时如用户取消或已切换空间，不继续提交', async () => {
    teamId.value = 7
    confirm.mockResolvedValueOnce(false).mockImplementationOnce(() => {
      teamId.value = 8
      return true
    })
    post.mockResolvedValue({ success: true, data: result })
    for (let n = 0; n < 2; n++)
      expect(await useProjectMove().moveWithPreview(project)).toBe(false)
    expect(post.mock.calls).toEqual(Array(2).fill(['/user/project/10/move-preview', { team_id: 0 }]))
  })

  it('只有历史版本受限时明确确认复制，原列表保留当前项目', async () => {
    post.mockResolvedValueOnce({ success: true, data: historyOnly })
      .mockResolvedValueOnce({ success: true, data: { id: 11 } })
    expect(await useProjectMove().moveWithPreview(project)).toBe(false)
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({ confirmText: 'common.shared.moveCopyAction' })
    expect(confirm.mock.calls[0]?.[0]?.message).toContain('#12 common.shared.moveVersion v5')
    expect(post.mock.calls[1]).toEqual(['/user/project/10/move', { team_id: 7, revision: 'v1', copy_current: true }])
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'common.shared.moveCopied' }))
  })

  it('时间线、团队策略与回收站阻塞只展示安全位置，不回显外部地址', async () => {
    teamId.value = 7
    const blockers = [
      { kind: 'timeline', canvas_id: 33, version: 42, reason: 'asset', url: '/upload/private' },
      { kind: 'canvas', canvas_id: 17, in_trash: true, reason: 'subject' },
    ]
    post.mockResolvedValueOnce({ success: true, data: { ...historyOnly, blockers } })
      .mockResolvedValueOnce({ success: true, data: { ...historyOnly, can_copy_current: false, copy_blocked_reason: 'team' } })
    for (let i = 0; i < 2; i++)
      expect(await useProjectMove().moveWithPreview(project)).toBe(false)
    expect(confirm.mock.calls[0]?.[0]?.message).toContain('#33 common.shared.moveTimeline v42')
    expect(confirm.mock.calls[0]?.[0]?.message).toContain('common.shared.moveTrash #17')
    expect(confirm.mock.calls[0]?.[0]?.message).not.toContain('private')
    expect(confirm.mock.calls[1]?.[0]?.message).toContain('common.shared.moveCopyTeam')
    expect(post.mock.calls.every(([url]) => url.endsWith('/move-preview'))).toBe(true)
  })

  it('复制时版本过期不能自动切换成移动，取消也不提交', async () => {
    confirm.mockResolvedValueOnce(false)
    post.mockResolvedValueOnce({ success: true, data: historyOnly })
      .mockResolvedValueOnce({ success: true, data: historyOnly })
      .mockResolvedValueOnce({ success: false, data: { reason: 'project_move_changed' } })
      .mockResolvedValueOnce({ success: true, data: { ...result, revision: 'v2' } })
    for (let i = 0; i < 2; i++)
      expect(await useProjectMove().moveWithPreview(project)).toBe(false)
    expect(post.mock.calls.filter(([url]) => url.endsWith('/move'))).toEqual([['/user/project/10/move', { team_id: 7, revision: 'v1', copy_current: true }]])
  })
})

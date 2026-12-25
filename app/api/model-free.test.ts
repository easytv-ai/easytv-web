import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { withModelQuota } from './model-free'

const auth = vi.hoisted(() => ({ team: 0, confirm: vi.fn() }))
vi.mock('~/utils/auth-user', () => ({ getUserId: () => '12' }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: () => auth.team }))
vi.mock('~/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: auth.confirm }) }))
vi.mock('./task', () => ({ taskApi: { models: async () => ({ success: false }) } }))

const quote = { success: false, data: { model: 'chat', points: 5, reason: 'model_free_quota_insufficient' } }

beforeEach(() => {
  auth.team = 0
  vi.stubGlobal('tryUseNuxtApp', () => ({
    runWithContext: (fn: () => unknown) => fn(),
    $i18n: { t: (key: string) => key },
  }))
  vi.stubGlobal('useState', () => ({ value: [{ model: 'chat', free_enabled: true }] }))
})

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

it('免费模型先提交零上限，确认后只重试一次，即使报价再次变动', async () => {
  const send = vi.fn().mockResolvedValue(quote)
  auth.confirm.mockResolvedValue(true)
  await withModelQuota({ model: 'chat' }, send)
  expect(send.mock.calls).toEqual([[0], [5]])
  expect(auth.confirm).toHaveBeenCalledOnce()
})

it('取消或切换空间时不会提交付费任务', async () => {
  const send = vi.fn().mockResolvedValue(quote)
  auth.confirm.mockResolvedValueOnce(false).mockImplementationOnce(() => {
    auth.team = 2
    return true
  })
  await withModelQuota({ model: 'chat' }, send)
  await withModelQuota({ params: { model: 'chat' } }, send)
  expect(send.mock.calls).toEqual([[0], [0]])
})

it('普通错误不重试，付费模型保持原路径', async () => {
  const send = vi.fn().mockResolvedValue({ success: false, data: { reason: 'network' } })
  await withModelQuota({ model: 'other' }, send)
  expect(send.mock.calls).toEqual([[undefined]])
  expect(auth.confirm).not.toHaveBeenCalled()
})

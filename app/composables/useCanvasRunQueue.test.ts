import { afterEach, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { useCanvasRunQueue } from './useCanvasRunQueue'
import type { GenerationTask } from '~/types/creative'

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), retry: vi.fn() }))
vi.mock('~/api/task', () => ({ default: api }))
vi.mock('~/composables/useCanvasJobPolling', () => ({ CANVAS_TASK_POLL_MS: 3000 }))
vi.mock('vue', async (original) => ({ ...await original<typeof import('vue')>(), onMounted: vi.fn() }))

const card = { id: 7, node_id: 'shot' }
const failed = { ...card, canvas_id: 1, status: 'failed', type: 'video' } as GenerationTask
const scopes: ReturnType<typeof effectScope>[] = []
function setup() {
  const scope = effectScope()
  scopes.push(scope)
  const opts = {
    canvasId: () => 1, open: () => false, t: (key: string) => key, notify: vi.fn(),
    confirm: vi.fn(), canRetryNode: vi.fn(() => true), applyTaskToNode: vi.fn(), pollTask: vi.fn(),
  }
  api.list.mockResolvedValue({ success: true, data: { items: [] } })
  return { opts, queue: scope.run(() => useCanvasRunQueue(opts))! }
}

afterEach(() => {
  for (const scope of scopes.splice(0))
    scope.stop()
  vi.resetAllMocks()
})

it.each(['result_expired', 'result_removed'] as const)('队列和已加载的失败卡片都禁止重试 %s', async (flag) => {
  const { queue } = setup()
  const blocked = { ...failed, [flag]: true }
  api.list.mockResolvedValueOnce({ success: true, data: { items: [] } })
    .mockResolvedValueOnce({ success: true, data: { items: [blocked] } })
  await queue.refresh()
  await queue.refresh()
  expect(queue.retryBlocks.has(card.id)).toBe(true)
  expect(await queue.retryTask(card)).toBe(false)
  expect(await queue.retryTask(blocked)).toBe(false)
  expect(api.get).not.toHaveBeenCalled()
  expect(api.retry).not.toHaveBeenCalled()
})

it('旧卡片查不到详情、任务被替换或输入已过期都不发起重试', async () => {
  const { queue, opts } = setup()
  api.get.mockResolvedValueOnce({ success: false })
    .mockResolvedValueOnce({ success: true, data: failed })
    .mockResolvedValueOnce({ success: true, data: { ...failed, result_expired: true } })
  opts.canRetryNode.mockReturnValueOnce(false)
  expect(await queue.retryTask(card)).toBe(false)
  expect(await queue.retryTask(card)).toBe(false)
  expect(await queue.retryTask(card)).toBe(false)
  expect(queue.retryBlocks.get(card.id)).toBe('assets.lifecycle.expired')
  expect(api.retry).not.toHaveBeenCalled()
})

it('可用的失败任务只重试一次，沿用原节点轮询新任务', async () => {
  const { queue, opts } = setup()
  const fresh = { ...failed, id: 8, status: 'pending' }
  api.get.mockResolvedValue({ success: true, data: failed })
  api.retry.mockResolvedValue({ success: true, data: fresh })
  expect(await Promise.all([queue.retryTask(card), queue.retryTask(card)])).toEqual([true, false])
  expect(api.retry).toHaveBeenCalledTimes(1)
  expect(opts.applyTaskToNode).toHaveBeenCalledWith('shot', fresh, card.id)
  expect(opts.pollTask).toHaveBeenCalledWith('shot', fresh.id)
})

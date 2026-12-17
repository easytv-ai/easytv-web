import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import taskApi from '~/api/task'
import { slowTaskCount } from './task-wait'
import { waitCanvasText } from './canvas-text-wait'

vi.mock('~/api/task', () => ({ default: { get: vi.fn() } }))
beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(taskApi.get).mockResolvedValue({ success: true, data: { status: 'running' } as never })
})
afterEach(() => {
  vi.resetAllMocks()
  vi.useRealTimers()
})

it('等待超过五分钟仍然只查同一任务，取到结果才收起提示', async () => {
  const pending = waitCanvasText(17, () => true, 'failed')
  await vi.advanceTimersByTimeAsync(300000)
  expect(slowTaskCount.value).toBe(1)
  vi.mocked(taskApi.get).mockResolvedValue({ success: true, data: { status: 'succeeded', result_text: 'done' } as never })
  await vi.advanceTimersByTimeAsync(5000)
  expect(await pending).toBe('done')
  expect(slowTaskCount.value).toBe(0)
  expect(vi.mocked(taskApi.get).mock.calls.every(([id]) => id === 17)).toBe(true)
})

it('面板关闭后停止轮询，不把晚到的结果应用到新面板', async () => {
  let open = true
  const pending = waitCanvasText(23, () => open, 'failed')
  const cancelled = expect(pending).rejects.toThrow('cancelled')
  open = false
  await vi.advanceTimersByTimeAsync(2000)
  await cancelled
  expect(taskApi.get).not.toHaveBeenCalled()
})

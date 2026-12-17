import { afterEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { CANVAS_TASK_POLL_MS, useCanvasJobPolling } from './useCanvasJobPolling'

const getTask = vi.hoisted(() => vi.fn())
vi.mock('~/api/task', () => ({ default: { get: getTask } }))
vi.mock('~/api/media', () => ({ default: {} }))
vi.mock('~/api/asset', () => ({ default: {} }))
vi.mock('vue', async importOriginal => ({
  ...await importOriginal<typeof import('vue')>(),
  onUnmounted: vi.fn(),
}))

afterEach(() => {
  vi.useRealTimers()
  getTask.mockReset()
})

function setup(task?: { taskId: number }) {
  vi.useFakeTimers()
  const updateNodeData = vi.fn()
  const polling = useCanvasJobPolling({
    findNode: id => ({ id, data: task ? { kind: 'image', label: id, prompt: '', content: '', mode: 'idle', ...task } : undefined }),
    nodes: ref([]),
    updateNodeData,
    pushHistory: vi.fn(),
    notify: vi.fn(),
    t: key => key,
    applyMediaJobToNode: vi.fn(),
  })
  return { ...polling, updateNodeData }
}

function response(id: number, status: string) {
  return { success: true, data: { id, status, type: 'image', progress: 0 } }
}

it('连续生成等待中换了任务，迟到的结果不能写回，也不能重启旧轮询', async () => {
  const task = { taskId: 1 }
  const { waitTask, updateNodeData } = setup(task)
  getTask.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(response(1, 'succeeded')), 100)))
  const waiting = waitTask('n', 1)
  await vi.advanceTimersByTimeAsync(CANVAS_TASK_POLL_MS)
  task.taskId = 2
  await vi.advanceTimersByTimeAsync(100)
  expect(await waiting).toBeNull()
  expect(updateNodeData).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('较早发出的查询迟到时，不能把已完成的图片改回生成中', async () => {
  const { pollTask, updateNodeData } = setup()
  getTask.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(response(1, 'running')), CANVAS_TASK_POLL_MS + 100)))
    .mockResolvedValue(response(1, 'succeeded'))
  pollTask('n', 1)
  await vi.advanceTimersByTimeAsync(CANVAS_TASK_POLL_MS * 2)
  expect(updateNodeData).toHaveBeenLastCalledWith('n', expect.objectContaining({ taskStatus: 'succeeded' }))
  expect(vi.getTimerCount()).toBe(0)
})

it('旧任务返回失败时不能停止同一节点的新任务轮询', async () => {
  const { pollTask, updateNodeData } = setup()
  getTask.mockResolvedValueOnce(response(1, 'failed')).mockResolvedValueOnce(response(2, 'running'))
    .mockResolvedValueOnce(response(2, 'succeeded'))
  pollTask('n', 1)
  pollTask('n', 2)
  await vi.advanceTimersByTimeAsync(CANVAS_TASK_POLL_MS)
  expect(updateNodeData).toHaveBeenCalledTimes(2)
  expect(updateNodeData).toHaveBeenLastCalledWith('n', expect.objectContaining({ taskId: 2, taskStatus: 'succeeded' }))
  expect(vi.getTimerCount()).toBe(0)
})

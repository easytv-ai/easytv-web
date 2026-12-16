import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GenerationTask } from '~/types/creative'
import { agentTaskQuestion, savedChatRows, watchTextTask, type TextRun } from './canvas-chat-text-run'

function task(status: GenerationTask['status'], patch: Partial<GenerationTask> = {}): GenerationTask {
  return {
    id: 102, canvas_id: 8, type: 'text', node_id: '', status,
    params: { agent: { question: '拍一段广告' } }, ...patch,
  } as GenerationTask
}

describe('右侧对话任务恢复', () => {
  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it.each<TextRun>([
    { kind: 'agent' },
    { kind: 'dialogue', refs: [{ assetId: 2, url: '/reference.jpg' }] },
    { kind: 'briefAsk', script: 'script' },
    { kind: 'briefDraft', title: 'draft', path: 'full' },
    { kind: 'briefDoc', title: 'shots', stage: 'board', path: 'full', picks: '16:9' },
  ])('前端和账号历史两次序列化后仍保留 $kind 的任务关联', (textRun) => {
    const user = { role: 'user', text: '拍一段广告' }
    const reply = { role: 'assistant', text: '', taskId: 102, textRun }
    const rows = [user, { ...reply, pending: true, undoToken: 9 }]
    const local = savedChatRows(rows)
    const remote = JSON.parse(JSON.stringify(savedChatRows(local)))
    expect(remote).toEqual([user, reply])
    expect(rows[1]).toMatchObject({ pending: true, undoToken: 9 })
  })

  it('未提交的临时气泡、历史已完成回复和媒体卡不会被当成等待中的文本', () => {
    const done = { role: 'assistant', taskId: 100, text: '回答' }
    const media = { role: 'assistant', card: { kind: 'media-confirm', waitingTaskId: 101 } }
    expect(savedChatRows([done, media, { role: 'assistant', pending: true }, { ...done, pending: true }])).toEqual([done, media])
  })

  it('离开时丢弃晚到响应，重新进入立即读取原任务，终态只收一次', async () => {
    vi.useFakeTimers()
    let release!: (task: GenerationTask) => void
    const get = vi.fn().mockImplementationOnce(() => new Promise<GenerationTask>((resolve) => { release = resolve }))
      .mockResolvedValueOnce(task('running', { result_text: '正在安排镜头' })).mockResolvedValue(task('succeeded'))
    const options = { taskId: 102, canvasId: 8, get, settled: vi.fn(), progress: vi.fn(async () => {}) }
    const leave = watchTextTask(options)
    await vi.advanceTimersByTimeAsync(2500)
    expect(get).toHaveBeenCalledTimes(1)
    leave()
    release(task('succeeded'))
    watchTextTask(options)
    await vi.advanceTimersByTimeAsync(0)
    expect(options.progress).toHaveBeenCalledExactlyOnceWith('正在安排镜头')
    expect(options.settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5000)
    expect(get.mock.calls).toEqual([[102], [102], [102]])
    expect(options.settled).toHaveBeenCalledExactlyOnceWith(task('succeeded'))
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['failed', 'cancelled', 'succeeded'] as const)('离开期间任务已 %s，回到对话直接展示终态', async (status) => {
    vi.useFakeTimers()
    const settled = vi.fn()
    const get = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(task(status))
    watchTextTask({ taskId: 102, canvasId: 8, get, settled })
    await vi.advanceTimersByTimeAsync(4000)
    expect(settled).toHaveBeenCalledExactlyOnceWith(task(status))
  })

  it.each([{ canvas_id: 9 }, { id: 109 }, { type: 'image' as const }])('不收错画布、任务或类型 %o', async (patch) => {
    vi.useFakeTimers()
    const settled = vi.fn()
    watchTextTask({ taskId: 102, canvasId: 8, get: async () => task('succeeded', patch), settled })
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toHaveBeenCalledExactlyOnceWith(null)
  })

  it('只为明确属于 Agent 的队列记录提供找回入口', () => {
    expect(agentTaskQuestion(task('running'))).toBe('拍一段广告')
    expect(agentTaskQuestion(task('running', { params: {} }))).toBe('')
    expect(agentTaskQuestion(task('running', { node_id: 'text1' }))).toBe('')
    expect(agentTaskQuestion(task('running', { type: 'video' }))).toBe('')
  })
})

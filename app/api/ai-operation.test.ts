import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { submitAI } from './ai-operation'
import http from './http'

vi.mock('./http', () => ({ default: { submitOperation: vi.fn(), get: vi.fn() } }))
vi.mock('~/utils/auth-user', () => ({ getUserId: () => '1' }))
vi.mock('~/utils/workspace', () => ({ readWorkspaceTeamId: () => 0 }))

const submit = vi.mocked(http.submitOperation)
const get = vi.mocked(http.get)
const done = { success: true, data: { text: 'ready' } }
const url = '/user/subtitle/translate'

beforeEach(() => {
  vi.useFakeTimers()
  const store = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store), removeItem: store.delete.bind(store) })
  submit.mockImplementation(async (_url, _body, key) => ({ success: true, operation_id: key }))
})

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('耗时 AI 请求', () => {
  it('相同输入只提交一次，收到受理编号后只轮询原任务', async () => {
    get.mockImplementationOnce(async path => ({ success: true, operation_id: path.split('/').pop() })).mockResolvedValueOnce(done)
    const one = submitAI(url, { text: 'first' })
    const two = submitAI(url, { text: 'first' })
    expect(two).toBe(one)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    const key = submit.mock.calls[0]![2]
    await vi.advanceTimersByTimeAsync(4000)
    expect(await one).toEqual(done)
    expect(get).toHaveBeenCalledTimes(2)
    expect(get).toHaveBeenCalledWith('/user/ai-operation/' + key)
    expect(submit).toHaveBeenCalledOnce()
  })

  it('提交响应丢失时先查询，网络恢复后继续取同一个结果', async () => {
    const lost = { success: false, transportError: 'network' }
    submit.mockResolvedValueOnce(lost)
    get.mockResolvedValue(lost)
    const result = submitAI(url, { text: 'second' })
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    await vi.advanceTimersByTimeAsync(11000)
    expect(await result).toEqual(lost)
    get.mockResolvedValue(done)
    expect(await submitAI(url, { text: 'second' })).toEqual(done)
    expect(submit).toHaveBeenCalledOnce()
    expect(new Set(get.mock.calls.map(([path]) => path)).size).toBe(1)
  })

  it('提交结果未知且还查不到编号时不自动重发，只在用户重试时沿用原编号', async () => {
    const timeout = { success: false, transportError: 'timeout' }
    submit.mockResolvedValueOnce(timeout).mockResolvedValueOnce(done)
    get.mockResolvedValue({ success: false, code: 'ai_operation_missing' })
    const pending = submitAI(url, { text: 'retry' })
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    await vi.advanceTimersByTimeAsync(2100)
    expect(await pending).toEqual(timeout)
    expect(submit).toHaveBeenCalledOnce()
    expect(await submitAI(url, { text: 'retry' })).toEqual(done)
    expect(submit.mock.calls[1]![2]).toBe(submit.mock.calls[0]![2])
  })

  it('旧接口直接返回业务结果时不再轮询', async () => {
    submit.mockResolvedValueOnce(done)
    expect(await submitAI(url, {})).toEqual(done)
    expect(get).not.toHaveBeenCalled()
  })
})

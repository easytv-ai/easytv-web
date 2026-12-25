import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import http from '~/api/http'
import { useChatModelMenu } from './useChatModelMenu'

vi.mock('~/api/http', () => ({ default: { get: vi.fn() } }))

const chat = { type: 'text', model: 'a', label: 'Chat', priced: true }
const video = { type: 'video', model: 'b', label: 'Video', priced: true }
const response = (...data: object[]) => ({ success: true, data })
const get = vi.mocked(http.get)

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key),
    setItem: (key: string, value: string) => store.set(key, value),
  })
})

afterEach(() => {
  get.mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('对话模型菜单', () => {
  it('完整清单未返回时即可选择文本模型，并合并预加载和点击请求', async () => {
    const menu = useChatModelMenu()
    const full = Promise.withResolvers<unknown>()
    get.mockResolvedValueOnce(response(chat, video)).mockReturnValueOnce(full.promise)
    const warm = menu.warmTextModels()
    const loading = menu.loadModels()
    await Promise.all([warm, menu.warmTextModels()])
    expect(get).toHaveBeenCalledTimes(2)
    expect(get).toHaveBeenCalledWith('/generation/models', { view: 'chat' })
    expect(menu.textModels.value).toEqual([chat])
    expect(menu.textLoading.value).toBe(false)
    expect(menu.modelsLoading.value).toBe(true)
    expect(menu.models.value).toEqual([])
    full.resolve(response({ ...chat, icon: 'new' }, video))
    await loading
    expect(menu.textModels.value[0]?.icon).toBe('new')
    expect(menu.models.value).toHaveLength(2)
  })

  it('完整清单即使为空也优先于迟到的菜单数据', async () => {
    const menu = useChatModelMenu()
    const slow = Promise.withResolvers<unknown>()
    get.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(response())
    const warm = menu.warmTextModels()
    await menu.loadModels()
    expect(menu.textLoading.value).toBe(false)
    slow.resolve(response(chat))
    await warm
    expect(menu.textModels.value).toEqual([])
  })

  it('刷新后同步展示，过期再取，完整清单更新时撤下已下架的模型', async () => {
    vi.useFakeTimers()
    get.mockResolvedValueOnce(response(chat, video))
    await useChatModelMenu().loadModels()
    const next = useChatModelMenu()
    void next.warmTextModels()
    expect(next.textModels.value).toEqual([chat])
    expect(get).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(61_000)
    get.mockResolvedValueOnce(response({ ...chat, label: 'new' }))
    const expired = useChatModelMenu()
    await expired.warmTextModels()
    expect(expired.textModels.value[0]?.label).toBe('new')
    get.mockResolvedValueOnce(response(video))
    await next.loadModels()
    expect(next.textModels.value).toEqual([])
  })

  it('跨组件复用请求，失败后允许重试，禁用存储也能显示', async () => {
    vi.stubGlobal('sessionStorage', undefined)
    const a = useChatModelMenu()
    const b = useChatModelMenu()
    get.mockResolvedValueOnce({ success: false })
    await Promise.all([a.loadModels(), b.loadModels()])
    expect(get).toHaveBeenCalledTimes(1)
    expect(a.textLoading.value).toBe(false)
    get.mockResolvedValueOnce(response(chat))
    await a.loadModels()
    expect(a.textModels.value).toEqual([chat])
  })
})

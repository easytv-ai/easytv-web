import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, effectScope, nextTick, ref, shallowRef, watch } from 'vue'
import { useHomeSkills } from './home-scenes'

const api = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('~/api/skill', () => ({ default: api }))

let mount: () => Promise<void>
let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  scope = effectScope()
  vi.stubGlobal('onMounted', (fn: typeof mount) => { mount = fn })
  for (const [name, fn] of Object.entries({ ref, shallowRef, watch, computed }))
    vi.stubGlobal(name, fn)
  api.list.mockResolvedValue({ success: true, data: { items: [] } })
})
afterEach(() => {
  scope.stop()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

function setup(tag: string) {
  const active = ref(tag)
  const state = scope.run(() => useHomeSkills(() => active.value))!
  return { active, ...state }
}

describe('首页按照精选成片分类推荐技能', () => {
  it.each([
    ['', undefined],
    ['电影美学', '专业影视'],
    ['短剧', '短剧漫剧'],
    ['动画游戏', '动漫游戏'],
    ['音乐 MV', '音乐MV'],
    ['商业广告', '商业广告'],
    ['新增分类', '新增分类'],
  ])('使用当前成片分类 %s', async (tag, category) => {
    setup(tag)
    await mount()
    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      page_size: tag === '商业广告' ? 24 : 8,
      category,
    })
  })

  it('快速切换不清空技能，慢请求才显示骨架，缓存命中后取消计时', async () => {
    vi.useFakeTimers()
    const items = [{ id: 1 }]
    api.list.mockResolvedValueOnce({ success: true, data: { items } })
      .mockImplementation(() => new Promise(() => {}))
    const state = setup('电影美学')
    await mount()
    state.active.value = '短剧'
    await nextTick()
    await vi.advanceTimersByTimeAsync(100)
    expect(state.loading.value).toBe(true)
    expect(state.shortcuts.value).toEqual(items)
    state.active.value = '电影美学'
    await nextTick()
    await vi.advanceTimersByTimeAsync(200)
    expect(state.loading.value).toBe(false)
    expect(state.shortcuts.value).toEqual(items)
    state.active.value = '音乐 MV'
    await nextTick()
    await vi.advanceTimersByTimeAsync(200)
    expect(state.loading.value).toBe(true)
    expect(state.shortcuts.value).toEqual([])
  })

  it('切换失败不显示旧分类的技能，可重试当前分类', async () => {
    api.list.mockResolvedValueOnce({ success: true, data: { items: [{ id: 1 }] } })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ success: true, data: { items: [{ id: 2 }] } })
    const state = setup('电影美学')
    await mount()
    state.active.value = '短剧'
    await nextTick()
    await nextTick()
    expect(state.failed.value).toBe(true)
    expect(state.shortcuts.value).toEqual([])
    await state.retry()
    expect(state.failed.value).toBe(false)
    expect(state.shortcuts.value).toEqual([{ id: 2 }])
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: '短剧漫剧' }))
  })

  it('切换后忽略旧请求，切回已有结果时使用缓存', async () => {
    let resolve!: (result: unknown) => void
    api.list.mockReturnValueOnce(new Promise(done => { resolve = done }))
      .mockResolvedValueOnce({ success: true, data: { items: [{ id: 22 }] } })
    const state = setup('电影美学')
    const first = mount()
    state.active.value = '短剧'
    await nextTick()
    resolve({ success: true, data: { items: [{ id: 11 }] } })
    await first
    expect(state.shortcuts.value).toEqual([{ id: 22 }])
    state.active.value = '音乐 MV'
    await nextTick()
    state.active.value = '短剧'
    await nextTick()
    expect(state.shortcuts.value).toEqual([{ id: 22 }])
    expect(api.list).toHaveBeenCalledTimes(3)
  })

  it('商业广告胶囊去掉电商工具卡', async () => {
    api.list.mockResolvedValue({
      success: true,
      data: { items: [{ id: 1, slug: '/campaign-poster' }, { id: 2, slug: '/story-tvc' }] },
    })
    const state = setup('商业广告')
    await mount()
    expect(state.shortcuts.value).toEqual([{ id: 2, slug: '/story-tvc' }])
    expect(state.items.value).toHaveLength(2)
  })
})

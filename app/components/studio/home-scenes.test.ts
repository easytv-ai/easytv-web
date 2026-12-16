import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, shallowRef, watch } from 'vue'
import { useHomeSkills } from './home-scenes'

const api = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('~/api/skill', () => ({ default: api }))

let mount: () => Promise<void>
let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  scope = effectScope()
  vi.stubGlobal('onMounted', (fn: typeof mount) => { mount = fn })
  for (const [name, fn] of Object.entries({ ref, shallowRef, watch }))
    vi.stubGlobal(name, fn)
  api.list.mockResolvedValue({ success: true, data: { items: [] } })
})
afterEach(() => {
  scope.stop()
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
    expect(api.list).toHaveBeenCalledWith({ page: 1, page_size: 4, category })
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
})

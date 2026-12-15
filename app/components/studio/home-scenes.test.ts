import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, effectScope, nextTick, ref, shallowRef, watch } from 'vue'
import { useHomeIndustries } from './home-scenes'

const api = vi.hoisted(() => ({ industries: vi.fn(), industrySkills: vi.fn(), list: vi.fn() }))
vi.mock('~/api/content', () => ({ default: api }))
vi.mock('~/api/skill', () => ({ default: api }))

let mount: () => Promise<void>
let scope: ReturnType<typeof effectScope>
beforeEach(() => {
  scope = effectScope()
  vi.stubGlobal('onMounted', (fn: typeof mount) => { mount = fn })
  for (const [name, fn] of Object.entries({ computed, ref, shallowRef, watch }))
    vi.stubGlobal(name, fn)
  api.list.mockResolvedValue({ success: true, data: { items: [] } })
})
afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

async function setup(response: unknown) {
  api.industries.mockResolvedValue(response)
  const state = scope.run(useHomeIndustries)!
  await mount()
  await nextTick()
  return state
}

describe('首页创作行业', () => {
  it('按后端排序选择首项，切换后不接受上一个行业迟到的响应', async () => {
    let resolve!: (result: unknown) => void
    api.industrySkills.mockReturnValueOnce(new Promise(done => { resolve = done }))
      .mockResolvedValueOnce({ success: true, data: [{ id: 22 }] })
    const state = await setup({ success: true, data: [
      { id: 7, tools: ['edit'], input_kind: 'audio' },
      { id: 3, tools: [], input_kind: 'script', work_category: '短剧' },
    ] })
    expect(state.tools.value).toEqual(['edit'])
    state.selected.value = 3
    await nextTick()
    resolve({ success: true, data: [{ id: 11 }] })
    await nextTick()
    expect(state.current.value?.work_category).toBe('短剧')
    expect(state.tools.value).toEqual([])
    expect(state.shortcuts.value).toEqual([{ id: 22 }])
    expect(api.list).not.toHaveBeenCalled()
  })

  it('全部停用时不恢复内置行业', async () => {
    const state = await setup({ success: true, data: [] })
    expect(state.industries.value).toEqual([])
    expect(state.current.value).toBeUndefined()
    expect(api.list).toHaveBeenCalledOnce()
  })

  it('只有旧接口 404 时按技能分类兼容，绝不提交临时编号', async () => {
    const state = await setup({ success: false, statusCode: 404 })
    state.selected.value = state.industries.value.find(row => row.input_kind === 'audio')!.id
    await nextTick()
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: '音乐MV' }))
    expect(api.industrySkills).not.toHaveBeenCalled()
  })
})

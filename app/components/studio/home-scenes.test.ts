import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHomeSkills } from './home-scenes'

const api = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('~/api/skill', () => ({ default: api }))

let mount: () => Promise<boolean>
beforeEach(() => {
  vi.stubGlobal('onMounted', (fn: typeof mount) => { mount = fn })
})
afterEach(() => {
  vi.unstubAllGlobals()
  api.list.mockReset()
})

describe('首页全分类技能', () => {
  it('不带作品分类，保留电商技能和第八项以后的技能，翻页保持顺序', async () => {
    const items = Array.from({ length: 48 }, (_, id) => ({ id: id + 1, slug: id === 0 ? '/campaign-poster' : '' }))
    api.list.mockResolvedValueOnce({ success: true, data: { items, total: 49 } })
      .mockResolvedValueOnce({ success: true, data: { items: [{ id: 49 }], total: 49 } })
    const state = useHomeSkills()
    await mount()
    expect(api.list).toHaveBeenCalledWith({ page: 1, page_size: 48 })
    expect(state.items.value).toEqual(items)
    expect(state.hasMore.value).toBe(true)
    await state.loadMore()
    expect(api.list).toHaveBeenLastCalledWith({ page: 2, page_size: 48 })
    expect(state.items.value.at(-1)?.id).toBe(49)
    expect(state.hasMore.value).toBe(false)
  })

  it('失败可重试，续页失败保留已有技能', async () => {
    api.list.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ success: true, data: { items: [{ id: 1 }], total: 2 } })
      .mockResolvedValueOnce({ success: false })
    const state = useHomeSkills()
    await mount()
    expect(state.failed.value).toBe(true)
    await state.reload()
    expect(state.failed.value).toBe(false)
    await state.loadMore()
    expect(state.items.value).toEqual([{ id: 1 }])
    expect(state.hasMore.value).toBe(true)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import contentApi from '~/api/content'
import { WORK_CATEGORIES } from '~/utils/work-categories'
import { useContentCategories } from './useContentCategories'

vi.mock('~/api/content', () => ({ default: { categories: vi.fn() } }))

describe('useContentCategories', () => {
  const categories = vi.mocked(contentApi.categories)

  beforeEach(() => {
    vi.stubGlobal('useState', (_key: string, init: () => unknown) => ref(init()))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    categories.mockReset()
  })

  it('keeps skills empty when all categories are disabled', async () => {
    categories.mockResolvedValue({ success: true, data: [] })
    const { names, load } = useContentCategories('skill')
    expect(names.value).toEqual([])
    await load()
    expect(names.value).toEqual([])
  })

  it('retries failed requests and keeps the configured skill order', async () => {
    categories.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
      success: true,
      data: [
        { id: 2, name: '发现', scope: 'skill', sort_order: 1 },
        { id: 1, name: '自定义分类', scope: 'skill', sort_order: 2 },
      ],
    })
    const { names, load } = useContentCategories('skill')
    await load()
    expect(names.value).toEqual([])
    await load()
    expect(categories).toHaveBeenCalledWith('skill')
    expect(names.value).toEqual(['发现', '自定义分类'])
  })

  it('keeps the existing work defaults when the list is empty', async () => {
    categories.mockResolvedValue({ success: true, data: [] })
    const { names, load } = useContentCategories('work')
    await load()
    expect(names.value).toEqual(WORK_CATEGORIES)
  })
})

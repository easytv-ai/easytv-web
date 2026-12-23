import { afterEach, expect, it, vi } from 'vitest'
import { computed, ref, toRef } from 'vue'
import { ALL_TAG, useWorkFeedView } from './work-feed-view'

afterEach(() => vi.unstubAllGlobals())

it('首页默认推荐全部精选作品，选中的分类停用后回到推荐', () => {
  const names = ref([ALL_TAG, '短剧', '商业广告'])
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('toRef', toRef)
  vi.stubGlobal('useState', (_key: string, init: () => unknown) => ref(init()))
  vi.stubGlobal('useContentCategories', () => ({ names }))

  const { activeTag, featuredTags, selectedTag } = useWorkFeedView(true)
  expect(featuredTags.value).toEqual([ALL_TAG, '短剧', '商业广告'])
  expect(activeTag.value).toBe(ALL_TAG)
  selectedTag.value = '商业广告'
  expect(activeTag.value).toBe('商业广告')
  names.value = ['短剧']
  expect(activeTag.value).toBe(ALL_TAG)
})

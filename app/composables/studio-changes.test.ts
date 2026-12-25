import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref, watch } from 'vue'
import type { Project, Work } from '~/types/creative'
import { useProjectChanges } from './useProjectChanges'
import { hiddenWorkId, useWorkChanges, useWorkFeedCache } from './useWorkChanges'
import { useStudioPaged } from './useStudioPaged'

beforeEach(() => {
  const state = new Map()
  vi.stubGlobal('useState', (key: string, init: () => unknown) => {
    if (!state.has(key)) state.set(key, ref(init()))
    return state.get(key)
  })
  vi.stubGlobal('watch', watch)
})
afterEach(() => vi.unstubAllGlobals())

describe('弹窗与外层列表同步', () => {
  it('删除、下架会立即移除作品，重新上架不会误删', () => {
    const modal = useWorkChanges()
    const page = useWorkChanges()
    modal.announce({ kind: 'remove', id: 2, status: 1 })
    expect(hiddenWorkId(page.change.value)).toBe(2)
    modal.announce({ kind: 'update', id: 3, status: 2 })
    expect(hiddenWorkId(page.change.value)).toBe(3)
    modal.announce({ kind: 'update', id: 3, status: 3 })
    expect(hiddenWorkId(page.change.value)).toBe(3)
    modal.announce({ kind: 'update', id: 3, status: 1 })
    expect(hiddenWorkId(page.change.value)).toBeUndefined()
  })

  it('点赞和评论按 ID 更新所有副本，后台发布后清空旧语言、热门和播放推荐快照', () => {
    const { rail } = useWorkChanges()
    const { announce, updateMetrics } = useWorkChanges()
    const work = { id: 1, like_count: 0, comment_count: 0 } as Work
    const other = { ...work, id: 2 }
    rail.value = [{ ...work }, other]
    const caches = ['all', 'featured'].map(useWorkFeedCache)
    for (const { pages, hot } of caches) {
      pages.value.zh = { items: [{ ...work }], total: 1, page: 1, loaded: true }
      pages.value.en = { items: [other], total: 1, page: 1, loaded: true }
      hot.value.items = [{ work: { ...work }, views: 0, likes_in_period: 0 }]
    }
    updateMetrics({ id: 1, liked: true, like_count: 1 })
    updateMetrics({ id: 1, comment_count: 2 })
    const patch = { liked: true, like_count: 1, comment_count: 2 }
    expect(rail.value[0]).toMatchObject(patch)
    expect(other.like_count).toBe(0)
    for (const { pages, hot } of caches) {
      expect(pages.value.zh?.items[0]).toMatchObject(patch)
      expect(hot.value.items[0]?.work).toMatchObject(patch)
    }
    announce({ kind: 'publish', id: 3, status: 1 })
    expect(rail.value).toEqual([])
    for (const { pages, hot } of caches) {
      expect(pages.value).toEqual({})
      expect(hot.value.items).toEqual([])
    }
  })

  it('旧页面卸载后，迟到的分页响应不能覆盖新页面快照', async () => {
    const cache = { value: { items: [{ id: 1 }], page: 1, total: 1, loaded: true } }
    const scope = effectScope()
    const page = scope.run(() => useStudioPaged({
      cache,
      fetch: async () => ({ items: [{ id: 1 }], total: 1 }),
    }))!
    const pending = page.reload()
    scope.stop()
    cache.value.items = [{ id: 2 }]
    await pending
    expect(cache.value.items).toEqual([{ id: 2 }])
  })

  it('正在刷新时收藏成功，旧响应不会还原收藏状态', async () => {
    const page = useStudioPaged({
      fetch: async () => ({ items: [{ id: 1, favorited: false }], total: 1 }),
    })
    await page.reload()
    const pending = page.reload()
    page.patchById(1, { favorited: true })
    await pending
    expect(page.items.value[0]?.favorited).toBe(true)
  })

  it('项目改名、批注及连续移除同步至两个独立列表，旧首屏不能还原记录', async () => {
    const scope = effectScope()
    const { comments, announce } = useProjectChanges()
    const rows = [{ id: 1, name: 'A', open_comments: 1 }, { id: 2, name: 'B' }] as Project[]
    const pages = scope.run(() => [1, 2].map(() => {
      const page = useStudioPaged<Project>({ fetch: async () => ({ items: rows, total: 2 }) })
      page.adopt(rows.map(row => ({ ...row })), 2)
      useProjectChanges().syncRows(page.items, page.removeById)
      return page
    }))!
    announce({ kind: 'rename', id: 1, name: 'C' })
    comments.value = { id: 1, delta: -1 }
    for (const page of pages)
      expect(page.items.value[0]).toMatchObject({ name: 'C', open_comments: 0 })
    const requests = pages.map(page => page.reload())
    announce({ kind: 'move', id: 1 })
    announce({ kind: 'trash', id: 2 })
    await Promise.all(requests)
    for (const page of pages) {
      expect(page.items.value).toEqual([])
      expect(page.total.value).toBe(0)
    }
    scope.stop()
  })
})

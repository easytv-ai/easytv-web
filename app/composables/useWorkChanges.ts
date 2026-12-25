import type { PagedSnap } from './useStudioPaged'
import type { RankWorkItem, Work } from '~/types/creative'

type WorkChange =
  | { kind: 'publish' | 'update' | 'remove', id: number, status: Work['status'] }
  | { kind: 'profile' | 'processed' }

type WorkMetrics = { id: number } & (
  | { liked: boolean, like_count: number }
  | { comment_count: number }
)

export function hiddenWorkId(change: WorkChange | null) {
  return change && 'id' in change && (change.kind === 'remove' || change.status !== 1) ? change.id : undefined
}

export function useWorkFeedCache(scope: string) {
  return {
    pages: useState<Record<string, PagedSnap<Work> | null>>(`studio-paged-bags:work-feed:${scope}`, () => ({})),
    hot: useState(`studio-work-feed-hot:${scope}`, () => ({ lang: '', items: [] as RankWorkItem[] })),
  }
}

export function workProcessing(work: Work) {
  return work.status === 0 && (work.playback_status === 'queued' || work.playback_status === 'processing')
}

/** 只在写入成功后通知。即使页面已卸载，也要让下次挂载跳过变更前的快照。 */
export function useWorkChanges() {
  const change = useState<WorkChange | null>('studio-work-change', () => null)
  const metrics = useState<WorkMetrics | null>('studio-work-metrics', () => null)
  const pending = useState<number[]>('studio-work-processing', () => [])
  function trackProcessing(work: Work) {
    if (workProcessing(work) && !pending.value.includes(work.id))
      pending.value = [...pending.value, work.id]
  }
  const rail = useState<Work[]>('watch-rail', () => [])
  const feeds = ['featured', 'all'].map(useWorkFeedCache)

  function announce(event: WorkChange) {
    if (event.kind === 'remove' && pending.value.includes(event.id))
      pending.value = pending.value.filter(id => id !== event.id)
    for (const { pages, hot } of feeds) {
      pages.value = {}
      hot.value = { lang: '', items: [] }
    }
    rail.value = []
    change.value = event
  }

  // 点赞、评论只更新对应卡片，不让已滚动多页的用户跳回第一页。
  function updateMetrics(patch: WorkMetrics) {
    function apply(work: Work) {
      if (work.id === patch.id)
        Object.assign(work, patch)
    }
    for (const { pages, hot } of feeds) {
      for (const page of Object.values(pages.value))
        page?.items.forEach(apply)
      hot.value.items.forEach(row => apply(row.work))
    }
    rail.value.forEach(apply)
    metrics.value = patch
  }

  return { change, metrics, announce, updateMetrics, rail, pending, trackProcessing }
}

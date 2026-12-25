import type { Paged } from '~/types/creative'
import { computed, getCurrentScope, onScopeDispose, ref, type Ref } from 'vue'

type PagedResult<T> = Pick<Paged<T>, 'items' | 'total'>

/** 跨页（画布 layout:false 会拆掉 keepalive）把列表快照留下来，回来不先闪骨架 */
export type PagedSnap<T> = {
  items: T[]
  page: number
  total: number
  loaded: boolean
  shifted?: boolean
}

/**
 * 本地删过行之后的续翻页码：服务端列表已经整体前移，再按「上一页 + 1」取会漏掉移进上一页的那几项。
 * 改取「第一个还没加载的偏移」所在的那一页，重叠的部分靠按 id 去重消掉。
 */
export function pageForOffset(loadedCount: number, pageSize: number) {
  const size = Math.max(1, Math.floor(pageSize) || 1)
  const count = Math.max(0, Math.floor(loadedCount) || 0)
  return Math.floor(count / size) + 1
}

/**
 * 创作台列表分页：首屏重置、上拉追加、按 id 去重。
 * fetch 在调用时读取最新筛选条件（keyword / type 等）。
 * 首次完成前 busy 为真（骨架屏）；刷新失败保留上一份列表；空列表只在成功且总数为 0 时出现。
 * cacheKey / cache：从画布返回时页面会重挂，用快照先画出上一份列表，后台再刷新。
 */
export function useStudioPaged<T extends { id: number | string }>(options: {
  pageSize?: number
  cacheKey?: string
  cache?: { value: PagedSnap<T> | null }
  /**
   * 当前筛选。和上次成功的条件不一样时，刷新期间 replacing 为真，
   * 列表用骨架换掉上一份；同一条件的后台刷新不算替换。
   */
  query?: () => unknown
  fetch: (page: number, pageSize: number) => Promise<PagedResult<T> | null | undefined>
}) {
  const pageSize = options.pageSize ?? 24
  const cache = options.cache ?? (options.cacheKey
    ? useState<PagedSnap<T> | null>(`studio-paged:${options.cacheKey}`, () => null)
    : null)
  const snap = cache?.value
  const items = ref<T[]>(snap?.items?.slice() ?? []) as Ref<T[]>
  const page = ref(snap?.page ?? 1)
  const total = ref(snap?.total ?? 0)
  const loading = ref(false)
  const loadingMore = ref(false)
  const loaded = ref(Boolean(snap?.loaded && (snap.items?.length || snap.total === 0)))
  const failed = ref(false)

  function persist() {
    if (!cache)
      return
    cache.value = {
      items: items.value.slice(),
      page: page.value,
      total: total.value,
      loaded: loaded.value,
      shifted,
    }
  }
  let seq = 0
  // 页面卸载后，旧响应不能再写入新实例共用的快照。
  if (getCurrentScope())
    onScopeDispose(() => { seq++ })
  // 本地插入或删除后按实际行数续翻，快照重挂也要保留这个标记。
  let shifted = snap?.shifted ?? false
  let mutations = 0

  function readQuery() {
    return JSON.stringify(options.query?.() ?? null)
  }

  /** 上次重置成功时的筛选。有快照时视为已经对上当前条件，回来刷新不先闪骨架 */
  const shownQuery = ref<string | null>(snap?.loaded ? readQuery() : null)
  const hasMore = computed(() => loaded.value && items.value.length < total.value)
  /** 还没成功过、也还没失败过：给列表留出骨架屏，避免先闪「暂无」 */
  const busy = computed(() => !loaded.value && !failed.value && items.value.length === 0)
  /** 筛选变了、新的一页还在路上：调用方把它传给列表的 loading，骨架换掉旧卡片 */
  const replacing = computed(() => Boolean(options.query) && loading.value && readQuery() !== shownQuery.value)

  async function load(reset: boolean, nextPage?: number) {
    if (!reset && (loading.value || loadingMore.value))
      return false
    const query = readQuery()
    if (reset) {
      loading.value = true
      loadingMore.value = false
    }
    else {
      loadingMore.value = true
    }
    const current = ++seq
    const target = reset ? 1 : (nextPage ?? page.value)
    const version = mutations
    try {
      const data = await options.fetch(target, pageSize)
      if (current !== seq)
        return false
      // 请求发出后已确认的写入优先于旧分页和旧总数。首次加载或切换筛选仍需取得新列表。
      if (version !== mutations) {
        if (reset && (!loaded.value || query !== shownQuery.value))
          return reload()
        return false
      }
      if (!data) {
        // 还有上一份列表时继续展示它；只有空着的时候才换成失败态，避免写成「暂无」
        failed.value = items.value.length === 0
        return false
      }
      const next = data.items ?? []
      page.value = target
      shifted = false
      if (reset)
        items.value = next
      else {
        const seen = new Set(items.value.map(item => item.id))
        items.value = [...items.value, ...next.filter(item => !seen.has(item.id))]
      }
      total.value = !reset && !next.length ? items.value.length : data.total
      loaded.value = true
      failed.value = false
      if (reset)
        shownQuery.value = query
      persist()
      return true
    }
    finally {
      if (current === seq) {
        loading.value = false
        loadingMore.value = false
      }
    }
  }

  async function reload(): Promise<boolean> {
    return load(true)
  }

  async function loadMore() {
    if (!loaded.value || loading.value || loadingMore.value)
      return
    if (items.value.length >= total.value)
      return
    // 页码只在取数成功后才前进；本地删过行就按偏移重算，避免漏掉前移的那一项
    await load(false, shifted ? pageForOffset(items.value.length, pageSize) : page.value + 1)
  }

  function patchById(id: T['id'], patch: Partial<T>) {
    const row = items.value.find(item => item.id === id)
    if (!row) return
    Object.assign(row, patch)
    mutations++
    persist()
  }

  function removeById(id: number | string) {
    const before = items.value.length
    items.value = items.value.filter(item => item.id !== id)
    if (items.value.length < before) {
      total.value = Math.max(0, total.value - 1)
      mutations++
      shifted = true
      persist()
    }
  }

  /** useFetch 已经拿到第一页时直接灌进来，列表组件不必再先画一版猜测骨架 */
  function adopt(nextItems: T[], nextTotal: number) {
    seq += 1
    items.value = nextItems.slice()
    total.value = nextTotal
    page.value = 1
    loaded.value = true
    failed.value = false
    loading.value = false
    loadingMore.value = false
    shifted = false
    shownQuery.value = readQuery()
    persist()
  }

  function fail() {
    seq += 1
    loading.value = false
    loadingMore.value = false
    failed.value = true
    loaded.value = items.value.length > 0
  }

  function prepend(item: T) {
    mutations++
    shifted = true
    const existed = items.value.some(row => row.id === item.id)
    items.value = [item, ...items.value.filter(row => row.id !== item.id)]
    if (!existed)
      total.value += 1
    persist()
  }

  return {
    items,
    page,
    total,
    loading,
    loadingMore,
    loaded,
    failed,
    hasMore,
    busy,
    replacing,
    pageSize,
    reload,
    loadMore,
    removeById,
    patchById,
    adopt,
    fail,
    prepend,
  }
}

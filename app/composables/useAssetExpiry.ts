import { computed, ref, watch } from 'vue'
import assetApi, { type AssetQuery, type AssetRetentionPolicy } from '~/api/asset'

/** 提醒栏只显示当前来源总数，状态菜单再按当前搜索和筛选范围统计。 */
export function useAssetExpiry(scope: () => AssetQuery | undefined, current: () => boolean) {
  const summary = ref<{ source: 'generated' | 'upload', total: number }>()
  const policy = ref<AssetRetentionPolicy>()
  const filters = computed(scope)
  const sourceTotal = computed(() => {
    const result = summary.value
    return result && result.source === filters.value?.source ? result.total : 0
  })
  const badge = computed(() => sourceTotal.value > 99 ? '99+' : String(sourceTotal.value))
  const filteredTotal = ref<number>()
  let revision = 0

  function clear() {
    revision++
    policy.value = undefined
    summary.value = undefined
    filteredTotal.value = undefined
  }

  async function refresh() {
    const token = ++revision
    const source = filters.value?.source
    if (!current() || !source || source === 'library') return
    const res = await assetApi.expiring(source).catch(() => null)
    if (token !== revision || !current() || source !== filters.value?.source || !res?.success || !res.data) return
    const { total, retention_policy } = res.data
    summary.value = { source, total }
    if (retention_policy) policy.value = retention_policy
    return total
  }

  const filteredQuery = computed(() => {
    const query = filters.value
    if (sourceTotal.value && query && (query.keyword || query.type || query.project_id !== undefined || query.project_state))
      return query
  })
  const total = computed(() => filteredQuery.value ? filteredTotal.value : sourceTotal.value)

  watch([filteredQuery, summary], ([query], [previous], onCleanup) => {
    if (query !== previous) filteredTotal.value = undefined
    if (!query) return
    let cancelled = false
    const timer = setTimeout(async () => {
      if (!current()) return
      const res = await assetApi.list({ ...query, retention: 'expiring', page: 1, page_size: 1 }).catch(() => null)
      if (!cancelled && current() && res?.success && res.data) filteredTotal.value = res.data.total
    }, query.keyword && query.keyword !== previous?.keyword ? 300 : 0)
    onCleanup(() => {
      cancelled = true
      clearTimeout(timer)
    })
  }, { flush: 'sync' })

  return { sourceTotal, badge, total, policy, refresh, clear }
}

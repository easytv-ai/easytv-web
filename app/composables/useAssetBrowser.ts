import { computed, reactive, shallowRef } from 'vue'
import assetApi, { type AssetQuery } from '~/api/asset'
import type { Asset, Paged } from '~/types/creative'
import { useStudioPaged } from './useStudioPaged'

export function useAssetBrowser(options: {
  filters: () => AssetQuery
  workspaceCurrent: () => boolean
  onError: (message?: string) => void
}) {
  let revision = 0
  function createPage(query: AssetQuery) {
    const token = ++revision
    return reactive(useStudioPaged<Asset>({
      async fetch(page, pageSize): Promise<Paged<Asset> | null> {
        if (token !== revision || !options.workspaceCurrent()) return null
        const res = await assetApi.list({ ...query, page, page_size: pageSize }).catch(() => null)
        if (token !== revision || !options.workspaceCurrent()) return null
        if (res?.success && res.data) {
          // 其他标签删掉前页记录时页码已错位，重新从第一页对齐。
          if (page > 1 && res.data.total !== listing.value.total) {
            await listing.value.reload()
            return null
          }
          return res.data
        }
        options.onError(res?.message)
        return null
      },
    }))
  }

  const listing = shallowRef(createPage({}))
  const assets = computed(() => listing.value.items)

  function loadPreviewMore(id: number) {
    if (!listing.value.hasMore) return
    const index = assets.value.findIndex(item => item.id === id)
    if (index >= 0 && index >= assets.value.length - 2) return listing.value.loadMore()
  }

  function clear() {
    listing.value = createPage({})
  }

  function reload() {
    listing.value = createPage({ ...options.filters() })
    return listing.value.reload()
  }

  return { listing, assets, loadPreviewMore, clear, reload }
}

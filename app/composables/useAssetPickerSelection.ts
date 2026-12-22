import { computed, ref } from 'vue'
import assetApi from '~/api/asset'
import type { Asset } from '~/types/creative'

/** 跨页选择允许保留不在当前页的记录。切回标签时，只有原先选中的附件需要复核。 */
export function useAssetPickerSelection(single: () => boolean) {
  const selected = ref<Asset[]>([])
  const preview = ref<Asset | null>(null)
  const selectionOrder = computed(() => new Map(selected.value.map((item, index) => [item.id, index + 1])))
  const isPicked = (id: number) => selectionOrder.value.has(id)
  const stale = new Set<number>()

  function discard(id: number) {
    selected.value = selected.value.filter(row => row.id !== id)
    if (preview.value?.id === id) preview.value = null
    stale.delete(id)
  }

  function togglePick(item: Asset) {
    if (isPicked(item.id)) discard(item.id)
    else selected.value = single() ? [item] : [...selected.value, item]
  }

  function reset() {
    selected.value = []
    preview.value = null
    stale.clear()
  }

  function markStale() {
    for (const item of selected.value) stale.add(item.id)
  }

  // 画布内通过 hold 统一核验。其他附件选择器没有画布可暂存，需确认旧选择仍然可用。
  async function validate(items: Asset[], valid: () => boolean) {
    for (const { id } of items) {
      if (!valid()) return false
      if (!stale.has(id)) continue
      const response = await assetApi.get(id).catch(() => null)
      if (!valid()) return false
      const row = response?.data
      if (!response?.success || !row || row.id !== id || row.retention_status === 'expired'
        || (row.source_removed_at && !row.library_category)) {
        discard(id)
        return false
      }
      stale.delete(id)
    }
    return true
  }

  return { selected, preview, selectionOrder, isPicked, togglePick, discard, reset, markStale, validate }
}

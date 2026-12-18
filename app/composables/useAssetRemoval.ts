import assetApi from '~/api/asset'
import type { Asset } from '~/types/creative'
import type { AssetSourceTab } from '~/utils/asset-library'
import { useStudioRemovalScope } from './useStudioRemovalScope'

/** 只操作确认时所在的列表。收藏使用独立的取消收藏操作。 */
export function useAssetRemoval(source: () => AssetSourceTab | null) {
  const { t } = useI18n()
  const { confirm } = useConfirm()
  const toast = useToast()
  const capture = useStudioRemovalScope(source)
  const removing = ref(false)
  const removeLabel = computed(() => {
    switch (source()) {
      case 'library': return t('assets.library.unsave')
      case 'generated': return t('assets.removal.generated')
      case 'upload': return t('assets.removal.upload')
      default: return ''
    }
  })

  async function remove(items: Pick<Asset, 'id' | 'name' | 'user_id' | 'team_id'>[]) {
    const scope = source()
    if (!scope || scope === 'favorites' || removing.value || !items.length) return
    const { valid, owns } = capture()
    if (!valid() || !items.every(owns)) {
      toast.add({ title: t('assets.library.notAllowed'), color: 'error' })
      return
    }
    const ids = [...new Set(items.map(item => item.id))]
    const title = removeLabel.value
    const selection = ids.length === 1 ? items[0]!.name : t('已选择 {n} 项', { n: ids.length })
    const hint = scope === 'library' ? t('assets.library.unsaveHint') : t('assets.removal.recordHint')
    removing.value = true
    try {
      const ok = await confirm({ title, message: [selection, hint].join('\n'), confirmText: title, danger: true })
      if (!ok || !valid()) return

      // 不重试或猜测断网、缺项等未确认结果，保留前面批次的成功项。
      const removed: number[] = []
      let error = ''
      for (let start = 0; start < ids.length; start += 100) {
        if (!valid()) return
        const batch = ids.slice(start, start + 100)
        const result = await assetApi.remove(scope, batch).catch(() => null)
        if (!valid()) return
        if (!result?.success || !result.data) {
          error = result?.message || t('删除失败')
          break
        }
        const { removed: done, missing } = result.data
        if (!Array.isArray(done) || !Array.isArray(missing)
          || batch.some(id => done.includes(id) === missing.includes(id))) {
          error = t('删除失败')
          break
        }
        removed.push(...batch.filter(id => done.includes(id)))
      }
      const complete = removed.length === ids.length
      toast.add({
        title: complete
          ? scope === 'library' ? t('assets.library.unsaved') : t('assets.removal.deleted', { n: removed.length })
          : t('assets.removal.partial', { done: removed.length, total: ids.length }),
        description: error || undefined,
        color: complete ? 'success' : 'error',
      })
      return { removed, complete }
    }
    finally {
      removing.value = false
    }
  }

  return { removing, removeLabel, remove }
}

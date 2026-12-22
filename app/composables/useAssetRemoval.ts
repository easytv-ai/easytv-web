import assetApi from '~/api/asset'
import type { Asset } from '~/types/creative'
import type { AssetSourceTab } from '~/utils/asset-library'
import { useStudioRemovalScope } from './useStudioRemovalScope'

/** 只操作确认时所在的列表。 */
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

  async function remove(items: Array<Pick<Asset, 'id' | 'name' | 'user_id' | 'team_id'> & Partial<Pick<Asset, 'source_removed_at' | 'source' | 'purpose'>>>) {
    const scope = source()
    if (!scope || removing.value || !items.length) return
    const { valid, owns } = capture()
    if (!valid() || !items.every(owns)) {
      toast.add({ title: t('assets.library.notAllowed'), color: 'error' })
      return
    }
    const ids = [...new Set(items.map(item => item.id))]
    const title = removeLabel.value
    const selection = ids.length === 1 ? items[0]!.name : t('已选择 {n} 项', { n: ids.length })
    const hint = scope === 'library' ? t('assets.library.unsaveHint') : t('assets.removal.recordHint')
    const lastEntry = scope === 'library' && items.some(item => item.source_removed_at || item.source === 'media' || item.purpose === 'project')
    removing.value = true
    try {
      const ok = await confirm({ title, message: [selection, hint, lastEntry && t('assets.lifecycle.lastEntry')].filter(Boolean).join('\n'), confirmText: title, danger: true })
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

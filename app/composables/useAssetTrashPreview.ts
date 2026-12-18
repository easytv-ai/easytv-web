import assetApi from '~/api/asset'
import type { Asset } from '~/types/creative'
import { formatAssetSize } from '~/utils/asset-format'
import { assetTrashPreview } from '~/utils/asset-trash-preview'

const size = (bytes: number) => formatAssetSize(bytes) || '0 B'

export function useAssetTrashPreview() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { teamId } = useWorkspace()
  const { confirm } = useConfirm()
  const toast = useToast()
  const previewing = ref(false)
  let active = true
  onActivated(() => { active = true })
  onDeactivated(() => { active = false })
  onScopeDispose(() => { active = false })

  async function confirmTrash(items: Asset[]) {
    if (previewing.value || !items.length)
      return []
    previewing.value = true
    const account = user.value?.id
    const team = teamId.value
    const valid = () => active && account === user.value?.id && team === teamId.value
    try {
      const ids = items.map(item => item.id)
      let incomplete = ''
      const preview = await assetTrashPreview(ids, async (batch) => {
        if (!valid())
          return null
        const res = await assetApi.deletePreview(batch)
        if (!res?.success && (res?.data as { reason?: string } | undefined)?.reason === 'asset_check_incomplete')
          incomplete = res.message || t('account.asset.referenceCheckIncomplete')
        return res?.success ? res.data ?? null : null
      }).catch(() => null)
      if (!valid())
        return []
      if (incomplete) {
        toast.add({ title: incomplete, color: 'error' })
        return []
      }
      const lines = preview
        ? [
            t('account.asset.impactCount', { n: preview.eligible.length, blocked: preview.protectedCount, missing: preview.missing }),
            t('account.asset.impactSize', { total: size(preview.legacy), kept: size(preview.retained), released: size(preview.releasable) }),
            ...(preview.unresolved ? [t('account.asset.unresolved', { n: preview.unresolved })] : []),
          ]
        : [t('account.asset.noPreview'), t('account.asset.trashHint')]
      if (preview && !preview.eligible.length) {
        toast.add({ title: lines[0], description: lines.slice(1).join(' '), color: 'neutral' })
        return []
      }
      const message = items.length === 1
        ? t('common.shared.trashConfirm', { name: items[0]!.name })
        : t('account.asset.bulkTrash', { n: items.length })
      const ok = await confirm({
        title: t('移到回收站'),
        message: [message, ...lines].join('\n'),
        confirmText: t('移到回收站'),
        danger: true,
      })
      return ok && valid() ? preview?.eligible ?? ids : []
    }
    finally {
      previewing.value = false
    }
  }

  return { previewing, confirmTrash }
}

import { onDeactivated, onScopeDispose, watch } from 'vue'
import projectApi from '~/api/project'
import StudioProjectTrashModal from '~/components/studio/StudioProjectTrashModal.vue'
import type { Project } from '~/types/creative'
import { useStudioRemovalScope } from './useStudioRemovalScope'

function preference(key: string) {
  try {
    const value = localStorage.getItem(key)
    if (value === 'keep' || value === 'trash')
      return value
  }
  catch { /* 浏览器禁用存储时保留默认选项。 */ }
}

/** 项目列表、侧栏、首页和画布共用。偏好只预选记录去向，不代替本次确认。 */
export function useProjectTrash() {
  const overlay = useOverlay()
  const route = useRoute()
  const { user } = useAuth()
  const { teamId, canGenerate } = useWorkspace()
  const { t } = useI18n()
  const toast = useToast()
  const capture = useStudioRemovalScope(() => route.fullPath)
  let busy = false
  let dismiss: (() => void) | undefined
  const cancel = () => dismiss?.()
  watch([() => route.fullPath, teamId, canGenerate, () => user.value?.id], cancel, { flush: 'sync' })
  onDeactivated(cancel)
  onScopeDispose(cancel)

  function canRemove(item: Project) {
    return canGenerate.value && (item.can_delete ?? !item.team_shared)
  }

  async function trashProject(item: Project) {
    if (busy || !canRemove(item))
      return false
    const { valid } = capture()
    if (!valid() || (item.team_id ?? 0) !== teamId.value) {
      toast.add({ title: t('common.shared.purgeReload'), color: 'error' })
      return false
    }
    busy = true
    const key = `project-trash-assets:${user.value?.id}:${teamId.value}`
    const { id, name } = item
    try {
      const modal = overlay.create(StudioProjectTrashModal, { destroyOnClose: true })
      dismiss = modal.close
      const choice = await modal.open({ id, name, preferred: preference(key) }).result
      dismiss = undefined
      if (!choice || !valid())
        return false
      const result = await projectApi.remove(id, choice.trashAssets).catch(() => null)
      if (!valid())
        return false
      if (!result?.success) {
        toast.add({ title: result?.message || t('删除失败'), color: 'error' })
        return false
      }
      try {
        if (choice.remember)
          localStorage.setItem(key, choice.trashAssets ? 'trash' : 'keep')
        else
          localStorage.removeItem(key)
      }
      catch { /* 偏好写入失败不影响本次移除。 */ }
      return true
    }
    finally {
      dismiss = undefined
      busy = false
    }
  }

  return { canRemove, trashProject }
}

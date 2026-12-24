import { onDeactivated, ref, watch, type Ref } from 'vue'
import projectApi from '~/api/project'
import type { Project } from '~/types/creative'
import { useStudioRemovalScope } from './useStudioRemovalScope'

/** 各入口只更新对应的卡片，保留已加载的页数、筛选和滚动位置。 */
export function useProjectCover(projects: Readonly<Ref<Project[]>>) {
  const { user } = useAuth()
  const { teamId, canGenerate } = useWorkspace()
  const route = useRoute()
  const { t } = useI18n()
  const toast = useToast()
  const coverTarget = ref<Project | null>(null)
  const changed = useState<Pick<Project, 'id' | 'cover_url'> | null>('studio-project-cover', () => null)
  const capture = useStudioRemovalScope(() => !!coverTarget.value)

  watch(changed, (cover) => {
    if (!cover) return
    const row = projects.value.find(item => item.id === cover.id)
    if (row) row.cover_url = cover.cover_url
  })

  function canChangeCover(item: Project) {
    return canGenerate.value && (!item.permission || item.permission === 'owner')
      && item.user_id === Number(user.value?.id) && (item.team_id ?? 0) === teamId.value
  }

  function closeCover() {
    coverTarget.value = null
  }
  watch([teamId, canGenerate, () => user.value?.id, () => route.fullPath], closeCover)
  onDeactivated(closeCover)

  async function saveCover(url: string) {
    const item = coverTarget.value
    const { valid } = capture()
    if (!item || !canChangeCover(item) || !valid()) {
      closeCover()
      toast.add({ title: t('assets.lifecycle.workspaceChanged'), color: 'error' })
      return
    }
    const result = await projectApi.update(item.id, { cover_url: url }).catch(() => null)
    if (!valid() || item !== coverTarget.value) return
    if (!result?.success) {
      toast.add({ title: result?.message || t('保存失败'), color: 'error' })
      return
    }
    changed.value = { id: item.id, cover_url: url }
    closeCover()
    toast.add({ title: t('已保存'), color: 'success' })
  }

  return { coverTarget, canChangeCover, saveCover }
}

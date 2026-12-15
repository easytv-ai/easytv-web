import workApi from '~/api/work'
import type { ClonePreview, Work } from '~/types/creative'

export function useWorkClone(current: () => Pick<Work, 'id' | 'source'> | null | undefined) {
  const { t } = useI18n()
  const toast = useToast()
  const { track } = useTrack()
  const { requireLogin } = useRequireLogin()
  const localePath = useLocalePath()

  function notify(title: string, color: 'error' | 'success') {
    toast.add({ title, color, close: false, progress: false, orientation: 'horizontal' })
  }

  const cloning = ref(false)

  // 做同款先看预览（API.md 14.3），确认后再复制
  const clonePreviewOpen = ref(false)
  const clonePreviewLoading = ref(false)
  const clonePreview = ref<ClonePreview | null>(null)

  async function onClone() {
    const work = current()
    if (!work || cloning.value || clonePreviewLoading.value)
      return
    track('watch_clone_click', { work_id: work.id })
    if (!requireLogin())
      return
    clonePreviewOpen.value = true
    clonePreviewLoading.value = true
    clonePreview.value = null
    try {
      const res = await workApi.clonePreview(work.id)
      if (!res?.success || !res.data) {
        clonePreviewOpen.value = false
        notify(res?.message || t('做同款失败，请稍后重试'), 'error')
        return
      }
      clonePreview.value = res.data
    }
    finally {
      clonePreviewLoading.value = false
    }
  }

  async function confirmClone() {
    const work = current()
    if (!work || cloning.value || !clonePreview.value)
      return
    track('watch_clone_confirm', { work_id: work.id, estimate: clonePreview.value?.estimate_points })
    cloning.value = true
    try {
      const res = await workApi.clone(work.id)
      if (!res?.success || !res.data?.canvas_id) {
        notify(res?.message || t('做同款失败，请稍后重试'), 'error')
        return
      }
      if (work.source)
        work.source.clone_count = (work.source.clone_count || 0) + 1
      clonePreviewOpen.value = false
      notify(t('已复制到我的项目，开始创作吧'), 'success')
      await navigateTo(localePath({ path: '/canvas', query: { id: String(res.data.canvas_id), project_id: res.data.project_id ? String(res.data.project_id) : undefined } }))
    }
    finally {
      cloning.value = false
    }
  }

  return { cloning, clonePreviewOpen, clonePreviewLoading, clonePreview, onClone, confirmClone }
}

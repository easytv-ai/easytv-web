import workApi from '~/api/work'
import { startHiddenAwarePoll } from '~/utils/hidden-poll'

// 发布弹窗可以先关。仅在本次会话见过转码中的作品时查草稿，离开页面或切换筛选不丢进度。
export default defineNuxtPlugin(() => {
  const { user } = useAuth()
  const { pending, announce } = useWorkChanges()
  watch(() => user.value?.id, () => { pending.value = [] })

  watch(pending, (ids, _, onCleanup) => {
    if (!ids.length) return
    let loading = false
    let page = 1
    const processing = new Set<number>()
    const tick = async () => {
      if (loading) return
      loading = true
      try {
        const res = await workApi.mine({ page, page_size: 100, status: 0 })
        if (pending.value !== ids || !res?.success || !res.data) return
        // 草稿按 ID 倒序。检查到目标所在范围再比对，不能把其他页的草稿误判为已完成。
        const rows = res.data.items ?? []
        for (const row of rows) {
          if (workProcessing(row)) processing.add(row.id)
        }
        const last = rows.at(-1)?.id
        if (last && page * 100 < res.data.total && ids.some(id => id < last)) {
          page++
          return
        }
        const remaining = ids.filter(id => processing.has(id))
        processing.clear()
        page = 1
        if (remaining.length !== ids.length) {
          pending.value = remaining
          announce({ kind: 'processed' })
        }
      }
      finally {
        loading = false
      }
    }
    onCleanup(startHiddenAwarePoll(tick, 8000))
  })
})

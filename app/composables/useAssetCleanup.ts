import { computed, onDeactivated, ref, shallowRef, watch } from 'vue'
import assetApi, { cleanupFilters, type CleanupDays, type CleanupFilter, type CleanupItem } from '~/api/asset'
import { fileCleanupSummary } from '~/utils/asset-library'
import { useStudioRemovalScope } from './useStudioRemovalScope'

// 每批在独立的 15 秒事务内复核引用、原件和封面，与列表展示数量分开。
const cleanupBatchSize = 5

/** 预览只读取当前空间中本人可清理的来源，确认时固定筛选和 ID，逐批复核。 */
export function useAssetCleanup(refresh: () => void) {
  const { t } = useI18n()
  const toast = useToast()
  const { user } = useAuth()
  const { teamId, canGenerate } = useWorkspace()
  const open = ref(false)
  const loading = ref(false)
  const saving = ref(false)
  const processed = ref(0)
  const failed = ref(false)
  const rows = shallowRef<CleanupItem[]>([])
  const policy = shallowRef<CleanupDays>()
  const idleHint = computed(() => {
    if (!policy.value) return ''
    const { generated_days: generated, upload_days: upload, compose_days: compose } = policy.value
    return generated === upload && generated === compose
      ? t('assets.cleanup.idleDays', { days: generated })
      : t('assets.cleanup.idleBySource', { generated, upload, compose })
  })
  const filters = ref<CleanupFilter[]>([])
  const chosen = ref(new Set<number>())
  const limit = ref(50)
  const review = shallowRef<CleanupItem[]>()
  const capture = useStudioRemovalScope(() => open.value)
  function matches(row: CleanupItem, key: CleanupFilter) {
    // 即使接口返回交叠标签，活跃项目也只能从独立选项进入清理清单。
    if ((row.project_state === 'active') !== (key === 'unused_project')) return false
    return row.filters.includes(key)
  }
  const counts = computed(() => cleanupFilters.map(key => ({
    key, count: rows.value.filter(row => matches(row, key)).length,
  })))
  const matching = computed(() => rows.value.filter(row => filters.value.some(key => matches(row, key))))
  const visible = computed(() => matching.value.slice(0, limit.value))
  const selected = computed(() => visible.value.filter(row => chosen.value.has(row.id)))
  const all = computed(() => !!visible.value.length && selected.value.length === visible.value.length)
  function toggleAll() {
    const remove = all.value
    for (const row of visible.value) {
      if (remove) chosen.value.delete(row.id)
      else chosen.value.add(row.id)
    }
  }
  watch(filters, () => {
    chosen.value.clear()
    limit.value = 50
    review.value = undefined
  }, { flush: 'sync', deep: true })
  const bytes = computed(() => selected.value.reduce((sum, item) => sum + item.size, 0))
  let valid: () => boolean = () => false

  function reset() {
    open.value = false
    processed.value = 0
    review.value = undefined
    filters.value = []
    chosen.value.clear()
    rows.value = []
    policy.value = undefined
    failed.value = loading.value = false
  }
  watch([teamId, canGenerate, () => user.value?.id], reset, { flush: 'sync' })
  onDeactivated(reset)

  async function preview() {
    if (loading.value || saving.value) return
    reset()
    open.value = true
    const scope = capture()
    valid = scope.valid
    loading.value = true
    const found = new Map<number, CleanupItem>()
    let cursor = 0
    try {
      do {
        if (!scope.valid()) break
        const res = await assetApi.previewCleanup(cursor).catch(() => null)
        if (!scope.valid()) break
        const data = res?.data
        if (!res?.success || !data || !Array.isArray(data.items)
          || !Number.isSafeInteger(data.next_before_id) || data.next_before_id < 0
          || (cursor && data.next_before_id >= cursor)
          || data.items.some(item => !Number.isSafeInteger(item?.id) || item.id <= 0
            || !Number.isSafeInteger(item.size) || item.size < 0 || !Array.isArray(item.filters)
            || !item.filters.length || item.filters.some(key => !cleanupFilters.includes(key)))) {
          failed.value = true
          return
        }
        // 分页期间若后台调整了期限，不能把不同标准的清单合并供确认。
        const days = data.retention_policy
        if (cursor === 0) policy.value = days
        if (days?.generated_days !== policy.value?.generated_days || days?.upload_days !== policy.value?.upload_days
          || days?.compose_days !== policy.value?.compose_days) {
          failed.value = true
          return
        }
        for (const item of data.items) found.set(item.id, item)
        cursor = data.next_before_id
      } while (cursor > 0)
      if (scope.valid()) rows.value = Array.from(found.values())
    }
    finally {
      if (valid === scope.valid) {
        loading.value = false
        if (!scope.valid()) reset()
      }
    }
  }

  function check() {
    if (!valid()) return reset()
    if (selected.value.length && !loading.value && !saving.value)
      review.value = selected.value
  }

  async function submit() {
    if (saving.value || !review.value?.length) return
    if (!valid()) return reset()
    const current = valid
    const ids = review.value.map(item => item.id)
    const keys = filters.value.slice()
    saving.value = true
    let done = 0
    let error = ''
    const files = fileCleanupSummary(t)
    try {
      for (let i = 0; i < ids.length; i += cleanupBatchSize) {
        if (!current()) return
        const batch = ids.slice(i, i + cleanupBatchSize)
        const res = await assetApi.cleanup(keys, batch).catch(() => null)
        if (!current()) return
        const data = res?.data
        if (!res?.success || !data || !Array.isArray(data.removed) || !Array.isArray(data.missing)
          || batch.some(id => data.removed.includes(id) === data.missing.includes(id))) {
          error = res?.message || t('删除失败')
          break
        }
        done += batch.filter(id => data.removed.includes(id)).length
        processed.value += batch.length
        files.add(data, data.removed)
      }
      const complete = done === ids.length
      toast.add({
        title: complete ? t('assets.removal.deleted', { n: done }) : t('assets.removal.partial', { done, total: ids.length }),
        description: files.description(error),
        duration: files.paused() ? 8000 : undefined,
        color: complete ? 'success' : 'error',
      })
      refresh()
    }
    finally {
      if (current === valid) {
        saving.value = false
        reset()
      }
    }
  }

  return {
    open, loading, saving, processed, cleanupBatchSize, failed, idleHint, counts, filters, chosen, matching,
    visible, limit, all, toggleAll, selected, bytes, review, preview, reset, check, submit,
  }
}

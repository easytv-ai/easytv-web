import { computed, onDeactivated, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import projectApi, { type ProjectPurgePreview } from '~/api/project'
import type { Project } from '~/types/creative'
import { canManageTrash } from '~/utils/project-trash'
import { useStudioRemovalScope } from './useStudioRemovalScope'

type PurgeRow = Pick<Project, 'id' | 'name'> & (
  | { info: ProjectPurgePreview, error?: never }
  | { info?: never, error: string }
)

function validPreview(info?: ProjectPurgePreview): info is ProjectPurgePreview {
  return !!info && info.blocked === false && !info.reason_code && !info.reason
    && typeof info.revision === 'string' && !!info.revision.trim()
    && [info.canvases, info.screenplays ?? 0, info.total, info.library, info.in_use, info.unused]
      .every(n => Number.isSafeInteger(n) && n >= 0)
    && info.library + info.in_use + info.unused === info.total
}

export function useProjectPurge(options: {
  active: () => boolean
  selected: Ref<number[]>
  items: Ref<Project[]>
  remove: (id: number) => void
  reload: () => Promise<unknown>
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const { user } = useAuth()
  const { teamId, canGenerate, isTeamAdmin } = useWorkspace()
  const capture = useStudioRemovalScope(options.active)
  const preview = shallowRef<{ valid: () => boolean, rows: PurgeRow[], all: boolean }>()
  const clearingAll = computed(() => !!preview.value?.all)
  const progress = ref('')
  const rows = computed(() => preview.value?.rows ?? [])
  const ready = computed(() => rows.value.filter(row => !!row.info))
  const skipped = computed(() => rows.value.length - ready.value.length)
  const unused = computed(() => ready.value.reduce((n, row) => n + (row.info?.unused ?? 0), 0))
  const filesPaused = computed(() => ready.value.some(row => row.info?.files_paused === true && row.info.unused > 0))
  const allowPartial = ref(false)
  const removeUnused = ref(false)
  const saving = ref(false)
  const pending = computed(() => !!preview.value || saving.value)
  const canConfirm = computed(() => !saving.value && ready.value.length > 0 && (!skipped.value || allowPartial.value))

  function blockedReason(info?: Pick<ProjectPurgePreview, 'reason' | 'reason_code'>) {
    const message = typeof info?.reason === 'string' ? info.reason.trim() : ''
    if (locale.value === 'zh' && /[\u4E00-\u9FFF]/.test(message))
      return message
    // 早期 API 只有可读原因，没有 reason_code。
    if (message === '资产保护期间暂停彻底删除，原有数据已保留')
      return t('projects.purge.paused')
    switch (info?.reason_code) {
      case 'purge_paused': return t('projects.purge.paused')
      case 'active_task': return t('projects.purge.activeTask')
      case 'recovery_conflict': return t('projects.purge.recoveryConflict')
      case 'linked_content': return t('projects.purge.linkedContent')
      case 'ownership': return t('projects.purge.ownership')
      case 'locked_timeline': return t('projects.purge.lockedTimeline')
      case 'verification_pending':
      default: return t('projects.purge.verificationPending')
    }
  }

  function reset() {
    preview.value = undefined
    progress.value = ''
    allowPartial.value = false
    removeUnused.value = false
  }
  watch([options.active, options.selected, teamId, canGenerate, () => isTeamAdmin?.value, () => user.value?.id], reset, { flush: 'sync' })
  onDeactivated(reset)
  onScopeDispose(reset)

  function stale() {
    reset()
    toast.add({ title: t('common.shared.purgeReload'), color: 'error' })
  }

  async function check(all = clearingAll.value) {
    if (saving.value || (!all && !options.selected.value.length))
      return
    reset()
    const { valid, owns } = capture()
    if (!valid())
      return stale()
    const loading = { valid, rows: [], all }
    preview.value = loading
    const ids = new Set(options.selected.value)
    const picked = all ? [] : options.items.value.filter(item => ids.has(item.id))
    if (all) {
      // 清空时重新获取完整列表，不把当前已滚动加载的几页当作全部。
      let total: number | undefined
      for (let page = 1; ; page++) {
        const res = await projectApi.trash({ page, page_size: 100 }).catch(() => null)
        if (preview.value !== loading)
          return
        const data = res?.success ? res.data : undefined
        if (!valid() || !data?.items?.length || !Number.isSafeInteger(data.total) || data.total <= 0 || (total !== undefined && total !== data.total))
          return stale()
        total = data.total
        picked.push(...data.items)
        if (picked.length >= total)
          break
      }
      if (picked.length !== total || new Set(picked.map(item => item.id)).size !== total)
        return stale()
    }
    if ((!all && picked.length !== ids.size) || !picked.every(item => canManageTrash(item, teamId.value, !!isTeamAdmin?.value, owns, !all)))
      return stale()
    const checked: PurgeRow[] = []
    for (const item of picked) {
      const { id } = item
      const name = item.team_shared ? item.name + ' · ' + (item.owner_nickname || '#' + item.user_id) : item.name
      progress.value = `${checked.length + 1} / ${picked.length}`
      const res = await projectApi.purgePreview(id).catch(() => null)
      if (preview.value !== loading)
        return
      if (!valid())
        return stale()
      const info = res?.success ? res.data : undefined
      if (validPreview(info) && (!item.team_shared || info.unused === 0))
        checked.push({ id, name, info })
      else
        checked.push({ id, name, error: blockedReason(info) })
    }
    preview.value = { valid, rows: checked, all }
  }

  async function submit() {
    const checked = preview.value
    if (!checked || !canConfirm.value)
      return
    const targets = ready.value
    const clean = removeUnused.value
    saving.value = true
    let deleted = 0
    let error = ''
    try {
      for (const { id, name, info } of targets) {
        if (preview.value !== checked || !checked.valid() || !info)
          return stale()
        const res = await projectApi.purge(id, info.revision, clean && info.unused > 0).catch(() => null)
        if (preview.value !== checked || !checked.valid())
          return stale()
        if (!res?.success) {
          const reason = res?.data?.reason === 'project_purge_changed'
            ? t('common.shared.purgeReload')
            : res?.data?.reason === 'project_purge_blocked'
              ? blockedReason({ reason_code: res.data.reason_code, reason: res.message })
              : res?.message || t('删除失败')
          error = `${name} · ${reason}`
          break
        }
        options.remove(id)
        deleted++
      }
      toast.add({
        title: t('common.shared.purgeDone', { n: deleted, total: checked.rows.length }),
        description: [error, skipped.value && t('projects.purge.skipped', { n: skipped.value })].filter(Boolean).join(' '),
        color: error ? 'error' : 'success',
      })
      options.selected.value = []
      await options.reload()
    }
    finally {
      reset()
      saving.value = false
    }
  }

  return { pending, clearingAll, progress, rows, ready, skipped, unused, filesPaused, allowPartial, removeUnused, saving, canConfirm, reset, check, submit }
}

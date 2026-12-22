import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AUTH_USER_STORAGE_KEY, getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId, WORKSPACE_STORAGE_KEY } from '~/utils/workspace'

/** 请求头从本地存储读取，必须和本标签显示的账号、空间一致。画布始终属于打开时的空间。 */
export function useAssetWorkspace(options: { pin?: boolean, onVisible?: () => void } = {}) {
  const { user } = useAuth()
  const { teamId } = useWorkspace()
  const changed = ref(false)
  const initial = options.pin ? { user: getUserId(), team: readWorkspaceTeamId() } : null

  function check() {
    const account = getUserId()
    const team = readWorkspaceTeamId()
    changed.value = account !== String(user.value?.id) || team !== teamId.value
      || !!initial && (account !== initial.user || team !== initial.team)
    return !changed.value
  }

  function onStorage(event: StorageEvent) {
    if (!event.key || event.key === WORKSPACE_STORAGE_KEY || event.key === AUTH_USER_STORAGE_KEY) check()
  }

  function onVisible() {
    if (document.visibilityState !== 'visible') return
    const wasChanged = changed.value
    if (check() && !wasChanged) options.onVisible?.()
  }

  watch([teamId, () => user.value?.id], check, { flush: 'sync' })
  onMounted(() => {
    check()
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisible)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('storage', onStorage)
    document.removeEventListener('visibilitychange', onVisible)
  })
  return { check, changed }
}

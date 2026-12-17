import { AUTH_USER_STORAGE_KEY, getUserId } from '~/utils/auth-user'

/** 其他标签页切换账号时，本页的登录状态可能尚未同步，立即收起私有内容并作废请求。 */
export function usePromptOwnerChange(reset: () => void) {
  const { user } = useAuth()
  let owner: string
  watch(() => user.value?.id ?? user.value?.user_id ?? user.value?.username, () => {
    owner = getUserId()
    reset()
  })

  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== AUTH_USER_STORAGE_KEY)
      return
    const current = getUserId()
    if (current !== owner) {
      owner = current
      reset()
    }
  }

  onMounted(() => {
    owner = getUserId()
    window.addEventListener('storage', onStorage)
  })
  onBeforeUnmount(() => window.removeEventListener('storage', onStorage))
}

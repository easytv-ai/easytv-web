import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'

/** 清空和批量删除可能跨多次请求。离开回收站、在其他标签页切换账号或空间后停止提交。 */
export function useTrashPurgeScope(inTrash: () => boolean) {
  const { user } = useAuth()
  const { teamId, canGenerate } = useWorkspace()
  let revision = 0
  function invalidate() { revision++ }
  watch([inTrash, teamId, () => user.value?.id], invalidate)
  onDeactivated(invalidate)
  onScopeDispose(invalidate)

  return () => {
    const start = revision
    const account = Number(user.value?.id)
    const team = teamId.value
    const valid = () => start === revision && inTrash() && canGenerate.value && account > 0
      && account === Number(user.value?.id) && String(account) === getUserId()
      && team === teamId.value && team === readWorkspaceTeamId()
    const owns = (item: { user_id: number, team_id?: number }) =>
      item.user_id === account && (item.team_id ?? 0) === team
    return { valid, owns }
  }
}

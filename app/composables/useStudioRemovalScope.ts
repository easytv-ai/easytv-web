import { getUserId } from '~/utils/auth-user'
import { readWorkspaceTeamId } from '~/utils/workspace'

/** 页面退场、切换列表或在其他标签页切换账号/空间后，之前的确认失效。 */
export function useStudioRemovalScope(scope: () => boolean | string | null) {
  const { user } = useAuth()
  const { teamId, canGenerate } = useWorkspace()
  let revision = 0
  function invalidate() { revision++ }
  watch([scope, teamId, () => user.value?.id, canGenerate], invalidate, { flush: 'sync' })
  onDeactivated(invalidate)
  onScopeDispose(invalidate)

  return () => {
    const start = revision
    const account = Number(user.value?.id)
    const team = teamId.value
    const valid = () => start === revision && !!scope() && canGenerate.value && account > 0
      && account === Number(user.value?.id) && String(account) === getUserId()
      && team === teamId.value && team === readWorkspaceTeamId()
    const owns = (item: { user_id: number, team_id?: number }) =>
      item.user_id === account && (item.team_id ?? 0) === team
    return { valid, owns }
  }
}

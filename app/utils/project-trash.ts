import type { Project } from '~/types/creative'

/** 清空和全选只覆盖本人。队友的项目需管理员明确逐项勾选。 */
export function canManageTrash(item: Project, team: number, admin: boolean, owns: (item: Project) => boolean, explicit: boolean) {
  if (item.can_delete === false || (item.team_id ?? 0) !== team) return false
  if (!item.team_shared) return owns(item)
  return explicit && team > 0 && admin && item.can_delete === true
}

/** 旧项目补登记前没有期限，不能依据删除时间推算。倒计时结束后，实际清理由服务端执行。 */
export function projectTrashDays(expiresAt: number | undefined, nowMs: number) {
  if (!expiresAt || !Number.isFinite(expiresAt) || expiresAt < 0)
    return null
  return Math.max(0, Math.ceil((expiresAt * 1000 - nowMs) / 86_400_000))
}

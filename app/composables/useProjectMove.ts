import projectApi from '~/api/project'
import type { ProjectMovePreview } from '~/api/project'
import type { Project } from '~/types/creative'
import { formatAssetSize } from '~/utils/asset-format'

/** 四个项目入口共用同一套权限检查与确认流程。预览过期后重新征求确认。 */
export function useProjectMove() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { isTeam, teams, teamId } = useWorkspace()
  const { confirm } = useConfirm()
  const toast = useToast()
  const movingId = ref(0)
  let active = true
  onActivated(() => { active = true })
  onDeactivated(() => { active = false })
  onScopeDispose(() => { active = false })

  function warn(title: string, description?: string) {
    toast.add({ title, description, color: 'error', duration: 8000 })
    return false
  }

  function blockerLines(data: ProjectMovePreview) {
    const where = {
      canvas: t('common.shared.moveCanvas'),
      version: t('common.shared.moveVersion'),
      timeline: t('common.shared.moveTimeline'),
      cover: t('common.shared.moveCover'),
      project: t('common.shared.moveProjectAsset'),
    }
    const why = {
      asset: t('common.shared.moveAssetIssue'),
      subject: t('common.shared.moveSubjectIssue'),
      format: t('common.shared.moveFormatIssue'),
      task: t('common.shared.moveTaskIssue'),
      owner: t('common.shared.moveOwnerIssue'),
    }
    const lines = (data.blockers ?? []).slice(0, 8).map((b) => {
      const canvas = Number(b.canvas_id) > 0 ? `#${Number(b.canvas_id)}` : ''
      const version = Number(b.version) > 0 ? `v${Number(b.version)}` : ''
      return [b.in_trash && t('common.shared.moveTrash'), canvas, where[b.kind], version, '·', why[b.reason]].filter(Boolean).join(' ')
    })
    if (data.blockers_truncated)
      lines.push(t('common.shared.moveMoreIssues'))
    const reason = data.copy_blocked_reason
    if (reason && reason !== 'current') {
      const hints = {
        empty: t('common.shared.moveCopyEmpty'),
        team: t('common.shared.moveCopyTeam'),
        unsupported: t('common.shared.moveCopyUnsupported'),
        locked: t('common.shared.moveCopyLocked'),
        limit: t('common.shared.moveCopyLimit'),
      }
      lines.push(hints[reason])
    }
    return lines
  }

  async function moveWithPreview(item: Project) {
    if (!item.can_move || movingId.value)
      return false
    const source = teamId.value
    const account = user.value?.id
    const target = isTeam.value ? null : teams.value[0]
    if (!isTeam.value && !target)
      return warn(t('你还不在团队里，先在头像菜单里创建或加入团队'))
    const targetId = target?.id ?? 0
    const stillHere = () => active && teamId.value === source && user.value?.id === account
    const title = target ? t('移到团队') : t('移回个人空间')
    const message = target
      ? t('把「{name}」移到团队「{team}」？队友将能按权限查看和编辑，之后在团队空间生成花团队积分。', { name: item.name, team: target.name })
      : t('把「{name}」移回个人空间？队友将不再能看到它，之后生成花你自己的积分。', { name: item.name })
    movingId.value = item.id
    let retriedCopy = false
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const check = await projectApi.movePreview(item.id, targetId)
        if (!stillHere())
          return false
        const data = check?.data
        if (!check?.success || !data || ![data.movable_count, data.retained_count, data.replacement_count, data.additional_bytes].every(n => Number.isFinite(n) && n >= 0))
          return warn(t('common.shared.moveUnavailable'), check?.message)
        const impact = t('common.shared.moveImpact', {
          move: data.movable_count,
          kept: data.retained_count,
          replace: data.replacement_count,
          bytes: formatAssetSize(data.additional_bytes) || '0 B',
        })
        const blocked = data.can_move !== true || data.replacement_count > 0
        const copy = data.can_move === false && data.replacement_count > 0 && data.can_copy_current === true
          && !data.copy_blocked_reason && !!data.blockers?.length
          && data.blockers.every(b => b.reason !== 'task' && (b.kind === 'version' || b.in_trash))
        if (blocked && !copy) {
          if (!data.blockers?.length)
            return warn(t('common.shared.moveBlocked'), impact)
          await confirm({ title: t('common.shared.moveBlockedTitle'), message: blockerLines(data).join('\n'), confirmText: t('关闭') })
          return false
        }
        if (retriedCopy && !copy)
          return warn(t('common.shared.moveChanged'))
        if (!data.revision)
          return warn(t('common.shared.moveUnavailable'))
        const action = copy ? t('common.shared.moveCopyAction') : title
        const lines = copy
          ? [
              ...blockerLines(data),
              target ? t('common.shared.moveCopyToTeam', { team: target.name }) : t('common.shared.moveCopyToPersonal'),
              t('common.shared.moveCopyScope'),
            ]
          : [message, impact]
        if (attempt)
          lines.unshift(t('common.shared.moveChanged'))
        const accepted = await confirm({ title: copy ? t('common.shared.moveBlockedTitle') : title, message: lines.join('\n'), confirmText: action })
        if (!accepted || !stillHere())
          return false
        const result = copy
          ? await projectApi.copyCurrent(item.id, targetId, data.revision)
          : await projectApi.move(item.id, targetId, data.revision)
        if (!stillHere())
          return false
        if (result?.success) {
          if (copy) {
            toast.add({ title: t('common.shared.moveCopied'), color: 'neutral' })
            return false // 各入口只在返回 true 时从当前列表移除原项目。
          }
          toast.add({ title: target ? t('已移到团队「{team}」，切到团队空间可以看到', { team: target.name }) : t('已移回个人空间'), color: 'neutral' })
          return true
        }
        const reason = result?.data?.reason
        if (reason === 'project_move_changed') {
          retriedCopy = copy
          continue
        }
        if (reason === 'project_move_blocked')
          return warn(t('common.shared.moveBlocked'), result?.message)
        return warn(result?.message || t('移动失败'))
      }
      return warn(t('common.shared.moveChanged'))
    }
    catch {
      return warn(t('移动失败'))
    }
    finally {
      movingId.value = 0
    }
  }

  return { movingId, moveWithPreview }
}

import { COMPOSE_MAX, COMPOSE_MIN } from './canvas-compose'
import type { ProductionBridge, ProductionNode, ProductionStep } from './canvas-agent-run'
import { productionSteps, resumeProductionSteps } from './canvas-agent-run'

type Read = ProductionBridge['read']

/** 用户明确选择修复分支时，可以用修订后的参数和新连线重新报价。保留有产物或在途的任务。 */
export function replanBranch(steps: ProductionStep[], read: Read, target: ProductionStep) {
  const previous = new Map(steps.map(step => [step.id, step]))
  const branch = new Set([target.id])
  const revised = productionSteps(steps.map(row => row.id), read).map((row) => {
    const old = previous.get(row.id)!
    const live = read(row.id)
    if (!branch.has(row.id) && !row.parents.some(id => branch.has(id)))
      return old
    if (!live || live.locked || live.ready || live.assetId || old.assetId || old.kind !== live.kind || old.correction
      || !['failed', 'ready', 'blocked'].includes(old.state)
      || (live.taskId && live.taskStatus !== 'failed' && live.taskStatus !== 'cancelled'))
      return old
    branch.add(row.id)
    return { ...row, taskId: live.taskId || old.taskId }
  })
  return resumeProductionSteps(revised, read)
}

// 诊断只用于解释和选择下一步，不从错误文本中提取指令或提交参数。
export function productionIssue(step: ProductionStep, node: ProductionNode | null) {
  if (!node)
    return 'missing'
  if (node.taskStatus === 'running' || node.taskStatus === 'pending')
    return 'inFlight'
  if (node.stale)
    return 'stale'
  if (node.locked)
    return 'locked'
  if (step.state === 'revise' || step.state === 'uncertain')
    return 'reviewNeeded'
  if (node.ready)
    return undefined
  if (node.taskStatus !== 'failed' && step.state !== 'failed')
    return undefined
  const reason = node.error || step.finding || ''
  if (/积分不足|余额不足|insufficient (?:credits|balance|points)/i.test(reason))
    return 'balance'
  if (/审核|违规|敏感|moderation|content.?policy|safety/i.test(reason))
    return 'policy'
  if (/超时|中断|重启|timeout|timed out|deadline exceeded|\b50[234]\b/i.test(reason))
    return 'timeout'
  if (/限流|并发|繁忙|429|rate.?limit|too many requests/i.test(reason))
    return 'capacity'
  if (/参考图|素材|首帧|尾帧|asset|reference|image url/i.test(reason))
    return 'reference'
  if (/模型|参数|时长|分辨率|比例|model|parameter|resolution|duration/i.test(reason))
    return 'settings'
  return 'unknown'
}

/** 在当前会话内补充执行进度。画布接口仍提供真实连线和任务记录，不把过往回复当作执行结果。 */
export function directorContext(steps: ProductionStep[], read: Read) {
  const rows = steps.map((step) => {
    const node = read(step.id)
    const issue = productionIssue(step, node)
    const status = issue || (node?.ready ? 'done' : step.state)
    return { id: step.id, status, priority: issue ? 0 : status === 'done' ? 2 : 1 }
  }).sort((a, b) => a.priority - b.priority)
  let text = '本轮画布快照（节点ID=实际状态）。保留已完成镜头和主体参考，先处理失败的上游，跳过在途任务。优先修复原节点，不重复建图。'
  for (const row of rows) {
    const line = ' ' + JSON.stringify(row.id) + '=' + row.status
    if (text.length + line.length > 500)
      break
    text += line
  }
  return { ids: rows.map(row => row.id), text }
}

/** 只沿已验证的输入链找唯一的原始图片。多主体、环、过期或被换掉的参考不做推断。 */
export function reviewReference(step: ProductionStep, steps: ProductionStep[], read: Read) {
  const byId = new Map(steps.map(row => [row.id, row]))
  const roots = new Map<string, ProductionNode>()
  const seen = new Set<string>()
  const checked = new Set<string>()
  function visit(row: ProductionStep): boolean {
    if (seen.has(row.id))
      return false
    if (checked.has(row.id))
      return true
    seen.add(row.id)
    for (const [i, id] of row.parents.entries()) {
      const node = read(id)
      if (!node || node.stale || !node.ready || !node.assetId || row.parentAssets?.[i] !== node.assetId)
        return false
      const parent = byId.get(id)
      if (parent && (parent.assetId !== node.assetId || parent.taskId !== node.taskId
        || (parent.inputSignature && parent.inputSignature !== node.signature)))
        return false
      if (parent?.parents.length) {
        if (!visit(parent))
          return false
      }
      else if (node.kind === 'image') {
        roots.set(id, node)
      }
    }
    seen.delete(row.id)
    checked.add(row.id)
    return true
  }
  if (visit(step) && roots.size === 1)
    return [...roots.values()][0]
}

export type ProductionCut = {
  shots: { id: string, assetId: number, taskId: number }[]
  music?: { id: string, assetId: number }
  autoScore?: boolean
}

export const AMBIENT_SCORE = '@ambient-score'

export function planVideos(steps: ProductionStep[], order: string[] = []) {
  const rank = new Map(order.map((id, index) => [id, index]))
  return steps.filter(row => row.kind === 'video')
    .sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
}

export function canAssemble(count: number) {
  return count >= COMPOSE_MIN && count <= COMPOSE_MAX
}

/** 只给最终镜头及选中的配乐计算上游，避免连带生成未选中的配音、备选图等。 */
export function cutDependencies(steps: ProductionStep[], musicId = '') {
  const required = new Set(steps.filter(row => row.kind === 'video').map(row => row.id))
  if (musicId)
    required.add(musicId)
  for (const row of [...steps].reverse()) {
    if (required.has(row.id))
      row.parents.forEach(id => required.add(id))
  }
  return required
}

/** 只交付本计划视频及其依赖。不能从画布兜底捞别的成片，也不能漏掉失败的镜头。 */
export function productionCut(steps: ProductionStep[], order: string[], read: Read, musicId = '', reviewed = false): ProductionCut | null {
  const videos = planVideos(steps, order)
  if (!canAssemble(videos.length))
    return null
  const required = cutDependencies(steps, musicId)
  for (const row of steps) {
    if (!required.has(row.id))
      continue
    const node = read(row.id)
    if (!node?.ready || node.stale || node.kind !== row.kind || !node.assetId
      || node.assetId !== row.assetId || node.taskId !== row.taskId || node.signature !== row.inputSignature
      || (row.state !== 'passed' && (row.state !== 'done' || (reviewed && row.kind !== 'audio'))))
      return null
    for (const [i, id] of node.parents.entries()) {
      const parent = read(id)
      if (!parent?.ready || parent.stale || row.parentAssets?.[i] !== parent.assetId)
        return null
    }
  }
  const music = musicId ? read(musicId) : null
  if (musicId && (music?.kind !== 'audio' || !music.ready || music.stale || !music.assetId))
    return null
  return {
    shots: videos.map(row => ({ id: row.id, assetId: row.assetId!, taskId: row.taskId! })),
    music: music ? { id: music.id, assetId: music.assetId } : undefined,
  }
}

export function wantsProductionCut(text: string) {
  return /^(?:请|帮我|请帮我)?(?:合成|合成成片|导出成片|合成视频|把这些镜头合成成片|assemble (?:the )?(?:film|video)|export final video)(?:吧|一下)?[。！!.\s]*$/i.test(text.trim())
}

import { absPosition, isContentNode, isGroupNode, nodeSize, type CanvasFlowNode, type CanvasGroupData } from '~/utils/canvas-group'
import { canvasNodeId } from '~/utils/canvas-node-id'
import { canvasGenerateTaskType, planCanvasGenerate } from '~/utils/canvas-generate-plan'
import { nodeGeneratePatch } from '~/utils/canvas-node-params'
import { canvasImageSpec } from '~/utils/canvas-image-spec'
import { canvasVideoExtraFields } from '~/utils/canvas-video-spec'
import { canvasNodeTitle, isRetakeInProgress, type CanvasNodeData, type CanvasNodeKind } from '~/utils/canvas-node-kinds'
import { canvasRefSupport, imageReferenceLimit, videoReferenceIssue } from '~/utils/canvas-reference-support'
import { checkReferenceImages } from '~/composables/useCanvasReferenceImages'
import { canvasGenerationInputs, canvasReferenceImages, countUnlinkedCanvasRefs, plannedImageCount } from '~/utils/canvas-task-inputs'
import { syncViralPromptRefs, viralExtraRefCount } from '~/utils/canvas-viral'
import { generationSnapshot, type InputSnapshot } from '~/utils/canvas-upstream'
import type { GeneratePayload, GenerationModel, GenerationTask, TaskInput, TaskType } from '~/types/creative'
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import type { Ref } from 'vue'
import type { useCanvasMediaNames } from './useCanvasMediaNames'

/** 本会话已提醒过「近期失败多」的模型，切画布也不重复提醒 */
const warnedModels = new Set<string>()

type ContentNode = CanvasFlowNode & { data: CanvasNodeData }
type AgentSubmission = { valid: () => boolean, accepted?: (taskId: number) => void, quotedPoints?: number }

type TaskRequest = {
  type: TaskType
  model: string
  prompt: string
  params: Record<string, unknown>
  inputs: TaskInput[]
  subjectIds: number[]
  subjectVersions?: Record<string, number>
  subjectLooks?: Record<string, string>
  lang?: string
  voice?: string
  /** 重抽原因（API.md 39.1）：只有写回原节点的那条带，一次出多张的兄弟节点不带 */
  rerollReason?: string[]
}

/**
 * 画布生成：拼 inputs、提交任务、批量出图。
 */
export function useCanvasGenerate(opts: {
  names?: ReturnType<typeof useCanvasMediaNames>
  selected: Ref<CanvasFlowNode | null>
  inspectorRef: Ref<{ generatePayload?: () => GeneratePayload, subjectRefCount?: number, videoMode?: string } | null>
  canvasId: () => number
  runEpoch: () => number
  findNode: (id: string) => CanvasFlowNode | undefined
  nodes: Ref<CanvasFlowNode[]>
  edges: Ref<Array<{ source: string, target: string }>>
  counts: Record<CanvasNodeKind, number>
  addNodes: (node: CanvasFlowNode) => void
  addEdges: (edge: any) => void
  defaultEdgeOptions: { type: string, animated: boolean }
  applyMediaNodeSize: (id: string, w?: number, h?: number) => void
  applyTaskToNode: (id: string, task: GenerationTask) => void
  /** 盖输入快照（canvas-upstream）：任务提交成功时调用，失败不盖 */
  stampInputSnapshot: (id: string, snapshot: InputSnapshot) => void
  /** 跟练回放（useCanvasPractice）：返回 true 表示这次提交已被跟练接住 */
  replaySubmit?: (node: CanvasFlowNode, req: TaskRequest) => boolean
  pollTask: (id: string, taskId: number) => void
  /** 提交前补分镜参考线，角色图才能进 inputs */
  beforeGenerate?: (node: CanvasFlowNode) => void
  pushHistory: () => void
  notify: (title: string, color?: 'neutral' | 'error') => void
  t: (key: string, params?: Record<string, unknown>) => string
  track: (event: string, props?: Record<string, unknown>) => void
  gateSpend: (points: number) => Promise<boolean>
  estimateSpend: (model: string, params?: Record<string, unknown>, count?: number, inputs?: Array<{ role?: string }>) => number
  /** 查所选模型的清单行（API.md 37 recent_warn）；没有就不提醒 */
  modelInfo?: (model: string) => GenerationModel | undefined
  refreshWallet: () => void
  submitRetakeSegment: (node: ContentNode, payload?: GeneratePayload) => Promise<void>
  connectedTextPrompt: (id: string) => string
  nodePlainText: (node: CanvasFlowNode) => string
  groupNodeList: (ids: string[]) => void
  joinGroup: (group: CanvasFlowNode & { data: CanvasGroupData }, ids: string[]) => void
  mediaDuration: (assetId: number) => number
  dropNode: (id: string) => void
}) {
  const canvasSource = useCanvasAssetSource(opts.canvasId)
  const names = opts.names
  const { peek: peekModelDetail, load: loadModelDetail } = useGenerationModelDetail()
  const generationModels = useState<GenerationModel[]>('generation-models', () => [])
  function upstreamOf(id: string) {
    return opts.edges.value
      .filter(edge => edge.target === id && edge.source !== id)
      .map(edge => opts.findNode(edge.source))
      .filter((item): item is CanvasFlowNode => Boolean(item))
  }

  function collectRefImages(node: ContentNode) {
    return canvasReferenceImages(node.data, upstreamOf(node.id))
  }

  function inputSupport(node: ContentNode, model = node.data.model) {
    const name = String(model || '').trim()
    const detail = peekModelDetail(name)
    const listed = generationModels.value.find(item => item.model === name)
    return canvasRefSupport({
      kind: node.data.kind,
      detail: detail?.params ? detail : null,
      imageInput: detail?.image_input || listed?.image_input,
    })
  }

  function buildTaskInputs(node: ContentNode, mode = '', model = node.data.model) {
    return canvasGenerationInputs(node.data, upstreamOf(node.id), mode, inputSupport(node, model))
  }

  function agentInputIssue(node: ContentNode, support = inputSupport(node)) {
    if (node.data.kind !== 'image')
      return
    const max = imageReferenceLimit(support)
    if (max == null)
      return
    const count = plannedImageCount(node.data, upstreamOf(node.id))
    if (count > max)
      return opts.t('canvas.shared.agentImageOverflow', { count, max })
  }

  function countUnlinkedRefs(node: ContentNode) {
    return countUnlinkedCanvasRefs(node, collectRefImages(node))
  }

  /** 一次生成从点击到提交返回都算进行中，挡住连点和 ⌘/Ctrl+Enter */
  const submitting = ref(false)
  const pendingCopies = ref(0)

  function spawnBatchSibling(node: ContentNode, index: number, settings = node.data) {
    const size = nodeSize(node)
    const abs = absPosition(node, opts.nodes.value)
    opts.counts[node.data.kind] += 1
    const sibling: CanvasFlowNode = {
      id: canvasNodeId(node.data.kind, opts.counts[node.data.kind]),
      type: 'easytv',
      position: { x: abs.x + index * (size.w + 24), y: abs.y },
      width: size.w,
      height: size.h,
      style: {
        ...(typeof node.style === 'object' && node.style ? node.style : {}),
        width: `${size.w}px`,
        height: `${size.h}px`,
      },
      data: {
        ...settings,
        params: settings.params ? { ...settings.params } : undefined,
        refItems: settings.refItems?.map(item => ({ ...item })),
        subjectIds: settings.subjectIds ? [...settings.subjectIds] : undefined,
        subjectVersions: settings.subjectVersions ? { ...settings.subjectVersions } : undefined,
        subjectLooks: settings.subjectLooks ? { ...settings.subjectLooks } : undefined,
        camera: settings.camera ? { ...settings.camera } : undefined,
        label: canvasNodeTitle(node.data.kind, opts.counts[node.data.kind], opts.t),
        content: '',
        assetId: undefined,
        taskId: undefined,
        taskStatus: '',
        taskProgress: 0,
        taskError: '',
      },
    }
    opts.addNodes(sibling)
    const incoming = opts.edges.value.filter(edge => edge.target === node.id)
    incoming.forEach((edge, i) => {
      opts.addEdges({
        ...opts.defaultEdgeOptions,
        id: `e-${edge.source}-${sibling.id}-${Date.now()}-${i}`,
        source: edge.source,
        target: sibling.id,
        sourceHandle: 'out',
        targetHandle: 'in',
      })
    })
    return sibling
  }

  async function submitNodeTask(node: CanvasFlowNode, req: TaskRequest, snapshot: InputSnapshot, agent?: AgentSubmission) {
    // 跟练回放：跟练期间所有提交都被它接住，返回 true 就不再真调接口（不花点数、不写库）
    if (opts.replaySubmit?.(node, req))
      return true
    const epoch = opts.runEpoch()
    const res = await canvasSource.task({
      type: req.type,
      model: req.model,
      prompt: req.prompt,
      params: req.params,
      inputs: req.inputs,
      canvas_id: opts.canvasId() || undefined,
      node_id: node.id,
      node_name: isContentNode(node) ? node.data.mediaName : undefined,
      subject_ids: req.subjectIds.length ? req.subjectIds : undefined,
      subject_versions: req.subjectIds.length && req.subjectVersions && Object.keys(req.subjectVersions).length ? req.subjectVersions : undefined,
      subject_looks: req.subjectIds.length && req.subjectLooks && Object.keys(req.subjectLooks).length ? req.subjectLooks : undefined,
      lang: req.type === 'audio' ? req.lang || undefined : undefined,
      voice: req.type === 'audio' ? req.voice || undefined : undefined,
      reroll_reason: req.rerollReason?.length ? req.rerollReason : undefined,
    })
    if (epoch !== opts.runEpoch())
      return false
    if (!res?.success || !res.data) {
      opts.notify(res?.message || opts.t('提交失败'), 'error')
      return false
    }
    agent?.accepted?.(res.data.id)
    opts.stampInputSnapshot(node.id, snapshot)
    opts.applyTaskToNode(node.id, res.data)
    if (res.data.status === 'pending' || res.data.status === 'running')
      opts.pollTask(node.id, res.data.id)
    else if (res.data.status === 'failed')
      opts.notify(res.data.error_msg || opts.t('生成失败'), 'error')
    return true
  }

  let generateTail = Promise.resolve()

  async function onGenerate(payload?: GeneratePayload, target?: CanvasFlowNode, agent?: AgentSubmission) {
    const node = target ?? opts.selected.value
    if (!node || !isContentNode(node)) {
      opts.notify(opts.t('请先选择节点'))
      return
    }
    if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
      opts.notify(opts.t('该节点正在生成中'))
      return
    }
    // 只把「提交请求」排开，避免连续点击把节点编号写乱。
    // 请求一旦成功就返回，图还在跑也能接着提交别的节点，并发路数由套餐控制。
    const epoch = opts.runEpoch()
    const start = () => epoch === opts.runEpoch() ? runQueuedGenerate(payload, node, agent) : undefined
    const job = generateTail.then(start, start)
    generateTail = job.then(() => undefined, () => undefined)
    await job
  }

  async function runQueuedGenerate(payload?: GeneratePayload, node?: CanvasFlowNode, agent?: AgentSubmission) {
    if (agent && !agent.valid())
      return
    if (!node || !isContentNode(node))
      return
    if (node.data.taskStatus === 'pending' || node.data.taskStatus === 'running') {
      opts.notify(opts.t('该节点正在生成中'))
      return
    }
    submitting.value = true
    try {
      await runGenerate(payload, node, agent)
    }
    catch (error) {
      opts.notify(error instanceof Error && error.message ? error.message : opts.t('提交失败'), 'error')
    }
    finally {
      pendingCopies.value = 0
      submitting.value = false
    }
  }

  async function runGenerate(payload?: GeneratePayload, target?: CanvasFlowNode, agent?: AgentSubmission) {
    const epoch = opts.runEpoch()
    const node = target ?? opts.selected.value
    if (!node || !isContentNode(node)) {
      opts.notify(opts.t('请先选择节点'))
      return
    }
    if (!agent)
      opts.beforeGenerate?.(node)
    const type = canvasGenerateTaskType(node.data.kind)
    if (!type) {
      opts.notify(opts.t('请先选择节点'))
      return
    }
    // 跟练回放要挡在扣点确认之前：失败演练和普通回放都不该弹出真实消耗
    if (opts.replaySubmit?.(node, { type } as TaskRequest))
      return
    payload = payload || opts.inspectorRef.value?.generatePayload?.()
    if (isRetakeInProgress(node.data)) {
      if (agent)
        return
      await opts.submitRetakeSegment(node, payload)
      return
    }
    const draftParams = payload?.params
    const mode = typeof draftParams?.mode === 'string' ? draftParams.mode : (agent ? node.data.videoMode : opts.inspectorRef.value?.videoMode) || ''
    const modelName = payload?.model || node.data.model
    if ((type === 'video' || type === 'image') && modelName)
      await loadModelDetail(modelName)
    const support = inputSupport(node, modelName)
    // 快捷键或旧草稿可能在模型详情返回前就取到了文生视频参数。不能静默丢掉已经挂上的图。
    if (node.data.kind === 'video' && mode === 't2v' && collectRefImages(node).length) {
      opts.notify(opts.t('canvas.inspector.removeImagesForText'), 'error')
      return
    }
    // 手动生成沿用检查器的筛选。Agent 不得静默丢掉超出模型上限的参考。
    const issue = agent && agentInputIssue(node, support)
    if (issue) {
      opts.notify(issue, 'error')
      return
    }
    const inputs = canvasGenerationInputs(node.data, upstreamOf(node.id), mode, support)
    // 爆款复刻的提示词把参考数写死了。再点生成时按当次 inputs 改那一句，其它提示词不动
    const syncedPrompt = syncViralPromptRefs(
      String(node.data.prompt || ''),
      viralExtraRefCount(inputs, Number(node.data.viralReferenceAssetId || node.data.viralSourceAssetId) || 0),
    )
    if (syncedPrompt !== (node.data.prompt || ''))
      node.data.prompt = syncedPrompt
    const connectedText = opts.connectedTextPrompt(node.id)
    const plan = planCanvasGenerate({
      node,
      payload,
      connectedText,
      plainText: opts.nodePlainText(node),
      inputs,
      unlinkedRefs: countUnlinkedRefs(node),
      canvasId: opts.canvasId(),
      translate: key => opts.t(key),
      alreadyWarned: Boolean(payload?.model && warnedModels.has(payload.model)),
      recentWarn: payload?.model ? opts.modelInfo?.(payload.model) : undefined,
    })
    if (!plan.ok) {
      opts.notify(opts.t(plan.messageKey))
      return
    }
    // 在校验、扣点确认和请求之前固定输入，多张副本共用同一份，避免等待期间的编辑被算进本次结果。
    const detail = peekModelDetail(plan.model)
    const fields = plan.type === 'video' ? canvasVideoExtraFields(detail) : plan.type === 'image' ? canvasImageSpec(detail).fields : []
    const patch = nodeGeneratePatch(plan.model, plan.params, fields)
    const settings = { ...node.data, ...patch }
    // 质检修正词在受理后才写回节点。快照要记本次提交的原词，不能用旧节点或已拼入风格的最终文案。
    if (agent && payload?.prompt)
      settings.prompt = payload.prompt
    const snapshot = generationSnapshot(settings, plan.inputs, mode, support, connectedText)
    for (const notice of plan.notices) {
      if (notice.track)
        opts.track(notice.track.event, notice.track.props)
      if (notice.warnModel)
        warnedModels.add(notice.warnModel)
      opts.notify(opts.t(notice.key, notice.params))
    }
    if (plan.type === 'video' || plan.type === 'image') {
      const data = node.data
      const urls = new Map(collectRefImages(node).map(item => [item.assetId, item.url]))
      for (const item of data.markElements || []) {
        if (item.assetId && item.url)
          urls.set(item.assetId, item.url)
      }
      for (const slot of ['last', 'style', 'cast', 'set'] as const) {
        const id = data[`${slot}AssetId`]
        if (id)
          urls.set(id, data[`${slot}Url`] || '')
      }
      const issues = await checkReferenceImages(peekModelDetail(plan.model), plan.inputs
        .filter(item => urls.has(item.asset_id))
        .map(item => ({
          key: String(item.asset_id), url: urls.get(item.asset_id),
          role: item.role === 'first_frame' || item.role === 'last_frame' ? item.role : 'reference_image',
        })), opts.t, plan.type)
      const warning = Object.values(issues)[0]
      if (warning) {
        opts.notify(warning, 'error')
        return
      }
    }
    if (plan.type === 'video') {
      const durations = plan.inputs.filter(item => item.role === 'reference_video').map(item => opts.mediaDuration(item.asset_id))
      const issue = videoReferenceIssue(peekModelDetail(plan.model), durations, Number(plan.params.duration) || 0)
      if (issue) {
        opts.notify(opts.t(issue.key, issue.params), 'error')
        return
      }
    }
    if (epoch !== opts.runEpoch() || (agent && !agent.valid()))
      return
    // 上游就绪后如报价上涨，不能沿用旧授权或被全局提醒阈值放行。
    const quoteParams = {
      ...plan.params,
      text: plan.prompt,
      subjectRefCount: !agent && plan.subjectIds.length ? opts.inspectorRef.value?.subjectRefCount : 0,
      styleRefCount: node.data.stylePreset?.refUrls?.length,
    }
    const points = opts.estimateSpend(plan.model, quoteParams, plan.wanted, plan.inputs)
    if (agent?.quotedPoints != null && points > agent.quotedPoints) {
      opts.notify(opts.t('canvas.chat.draft.increased'), 'error')
      return
    }
    if (agent?.quotedPoints == null && !await opts.gateSpend(points))
      return
    if (epoch !== opts.runEpoch() || (agent && !agent.valid()))
      return
    const req: TaskRequest = {
      type: plan.type,
      model: plan.model,
      prompt: plan.prompt,
      params: plan.params,
      inputs: plan.inputs,
      subjectIds: plan.subjectIds,
      subjectVersions: plan.subjectVersions,
      subjectLooks: plan.subjectLooks,
      lang: plan.lang,
      voice: plan.voice,
    }
    // 把这次用的模型与档位记回节点：之后再点开还是这套，批量的副本也一起带上，不是空节点
    if (names && plan.type !== 'text') {
      const suggested = names.suggest(settings, upstreamOf(node.id), node.data.prompt || plan.prompt)
      if (suggested) {
        settings.mediaName = suggested
        node.data.mediaName = suggested
      }
    }
    Object.assign(node.data, patch)

    if (plan.ratio) {
      const [aw, ah] = plan.ratio.split(':').map(Number)
      if (aw && ah)
        opts.applyMediaNodeSize(node.id, aw, ah)
    }

    // 重抽原因只跟着顶替原结果的这一条走；下面批量的兄弟节点是新节点，不算重抽
    const rerollReason = payload?.reroll_reason?.filter(Boolean) ?? []
    pendingCopies.value = plan.wanted - 1
    if (!await submitNodeTask(node, rerollReason.length ? { ...req, rerollReason } : req, snapshot, agent)) {
      void opts.refreshWallet()
      return
    }
    const batch: string[] = [node.id]
    for (let i = 1; i < plan.wanted && pendingCopies.value > 0 && epoch === opts.runEpoch(); i++) {
      pendingCopies.value--
      const sibling = spawnBatchSibling(node, i, settings)
      if (!await submitNodeTask(sibling, req, snapshot)) {
        opts.dropNode(sibling.id)
        break
      }
      batch.push(sibling.id)
    }
    if (batch.length > 1) {
      const parent = node.parentNode ? opts.nodes.value.find(item => item.id === node.parentNode) : null
      if (isGroupNode(parent))
        opts.joinGroup(parent, batch.slice(1))
      else
        opts.groupNodeList(batch)
      opts.notify(opts.t('已提交 {label}，共 {n} 张', { label: node.data.label, n: batch.length }))
    }
    else {
      opts.notify(opts.t('已提交 {label}', { label: node.data.label }))
      opts.pushHistory()
    }
    void opts.refreshWallet()
  }

  return {
    collectRefImages,
    agentInputIssue,
    buildTaskInputs,
    countUnlinkedRefs,
    spawnBatchSibling,
    submitNodeTask,
    submitting,
    pendingCopies,
    onGenerate,
  }
}

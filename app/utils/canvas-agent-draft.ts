import type { GenerationModel, GenerationModelDetail } from '~/types/creative'
import type { AgentAsk, AgentReferences, AssistChange, AssistNodeSummary } from './canvas-assist'
import type { ProductionBridge } from './canvas-agent-run'
import type { CanvasWorkflowGraph } from './canvas-workflow'
import { agentReferenceTargets } from './canvas-agent-media'
import { canvasVideoSpec } from './canvas-video-spec'
import { IMAGE_FRAME_RATIOS } from './canvas-image-spec'
import { canvasRefSupport, imageReferenceLimit } from './canvas-reference-support'
import { rankShotReferences, type ShotReference } from './canvas-shot-references'

export type DraftItem = {
  index: number
  node?: string
  label: string
  kind: 'image' | 'video' | 'audio'
  model: string
  params: Record<string, unknown>
  inputs: { role: string, duration?: number, parent?: string, assetId?: number, priority?: number, excluded?: boolean }[]
}

export type AgentDraft = {
  items: DraftItem[]
  page: number
  review: boolean
  retry: boolean
}
export type QuestionGroup = {
  page: number
  answers: { picks: number[], note: string }[]
}

export function groupAnswer(ask: AgentAsk, group: QuestionGroup) {
  return [ask, ...ask.more || []].map((q, index) => {
    const answer = group.answers[index]!
    const text = [...answer.picks.map(p => q.options[p]), answer.note.trim()].filter(Boolean).join('、')
    return text ? q.question + ' ' + text : ''
  }).filter(Boolean).join('\n')
}

export function draftOptions(model?: GenerationModel, detail?: GenerationModelDetail | null) {
  const spec = canvasVideoSpec(detail)
  const durations = model?.durations?.filter(x => x > 0) || []
  const resolutions = model?.resolutions?.filter(Boolean) || []
  return {
    durations: durations.length ? durations : spec.durationsDeclared ? spec.durations : [],
    resolutions: resolutions.length ? resolutions : spec.resolutionsDeclared ? spec.resolutions : Object.keys(model?.price_factors?.resolution || {}),
    ratios: model?.type === 'video' ? spec.ratios : [...IMAGE_FRAME_RATIOS],
    audio: spec.audio === 'show',
  }
}

export function draftModels(models: GenerationModel[], item: DraftItem) {
  return models.filter(m => m.type === item.kind && m.priced
    && !(item.kind === 'image' && item.inputs.some(input => !input.excluded) && m.image_input === 'none')
    && (m.model === item.model || !m.abilities?.some(a => ['upscale', 'matting', 'transcribe'].includes(a))))
}

// 切换模型时，不能静默把 15 秒改成 5 秒。保留不兼容的值，等用户重新选择。
export function selectDraftModel(item: DraftItem, model: GenerationModel) {
  if (item.model !== model.model) {
    item.model = model.model
    for (const key of ['resolution', 'size', 'clarity', 'width', 'height', 'audio', 'generate_audio'])
      delete item.params[key]
  }
  if (item.kind !== 'video')
    return
  const options = draftOptions(model)
  if (!item.params.resolution && options.resolutions.length)
    item.params.resolution = options.resolutions.find(v => /^720p$/i.test(v)) || options.resolutions[0]
  if (!item.params.duration)
    item.params.duration = options.durations.includes(5) ? 5 : options.durations[0] || 5
}

export function draftImageOverflow(item: DraftItem, detail?: GenerationModelDetail | null, imageInput?: string) {
  if (item.kind !== 'image' || !item.inputs.length)
    return
  const count = item.inputs.filter(input => !input.excluded && input.role === 'reference_image').length
  const max = imageReferenceLimit(canvasRefSupport({ kind: item.kind, detail, imageInput: detail?.image_input || imageInput }))
  if (max != null && count > max)
    return { count, max }
}

export function supportsDraftInputs(item: DraftItem, detail?: GenerationModelDetail | null, imageInput?: string) {
  if (item.kind === 'image')
    return !draftImageOverflow(item, detail, imageInput)
  if (!item.inputs.length || item.kind !== 'video')
    return true
  const support = canvasRefSupport({ kind: item.kind, detail })
  if (!support.known)
    return true
  const images = item.inputs.filter(input => input.role === 'reference_image').length
  const videos = item.inputs.filter(input => input.role === 'reference_video').length
  if (videos && (!support.roles.has('reference_video') || videos > (support.maxCount.reference_video ?? Infinity)))
    return false
  if (!images)
    return true
  const frames = Number(support.roles.has('first_frame')) + Number(support.roles.has('last_frame'))
  return images <= frames || (support.roles.has('reference_image') && images <= (support.maxCount.reference_image ?? Infinity))
}

/** 只调整本轮新建的连线和绑定图，不动已有画布。预留 from 连线，按原顺序提交选中的输入。 */
export function fitDraftReferences(row: DraftItem, detail?: GenerationModelDetail | null, imageInput?: string) {
  if (row.kind !== 'image')
    return
  const max = imageReferenceLimit(canvasRefSupport({ kind: row.kind, detail, imageInput: detail?.image_input || imageInput }))
  if (max == null && !detail?.params)
    return
  const images = row.inputs.filter(input => input.role === 'reference_image')
  const choices = images.filter(input => input.parent || input.assetId)
  const available = Math.max(0, (max ?? Infinity) - (images.length - choices.length))
  choices.sort((a, b) => (a.priority ?? Infinity) - (b.priority ?? Infinity))
  choices.forEach((input, i) => {
    if ((input.priority ?? Infinity) < 0) {
      delete input.excluded
      return
    }
    if (i >= available)
      input.excluded = true
    else if (input.excluded)
      delete input.excluded
  })
}

export function draftReferenceIds(draft: AgentDraft) {
  const selected = new Map<string, Set<number>>()
  for (const row of draft.items) {
    if (row.inputs.some(input => input.assetId && input.excluded))
      selected.set(row.node || row.label, new Set(row.inputs.flatMap(input => input.assetId && !input.excluded ? [input.assetId] : [])))
  }
  return selected
}

export function createDraft(changes: AssistChange[], models: GenerationModel[], fallback: (kind: string) => string, refs: AgentReferences, context: AssistNodeSummary[] = []) {
  const items: DraftItem[] = []
  const targets = agentReferenceTargets(changes, refs)
  function append(index: number, kind: string, data: Record<string, unknown>, node?: string) {
    if (kind !== 'image' && kind !== 'video' && kind !== 'audio')
      return
    const label = String(data.label || node || kind)
    const change = changes[index]!
    const attached = targets.has(node || label) ? refs.images : []
    const inputs: DraftItem['inputs'] = attached.map(image => ({ role: 'reference_image', assetId: image.assetId }))
    const candidates: ShotReference[] = attached.map((image, i) => ({ label: image.name, imageNumber: i + 1 }))
    if (change.from) {
      const parent = context.find(row => row.id === change.from)
      if (parent?.kind === 'video')
        inputs.push({ role: 'reference_video', duration: parent.duration })
      else if (parent?.kind === 'image')
        inputs.push({ role: 'reference_image' })
    }
    if (node && change.graph) {
      for (const edge of change.graph.edges.filter(e => e.target === node)) {
        const parent = change.graph.nodes.find(n => n.id === edge.source)
        if ((parent?.kind === 'image' || parent?.kind === 'video') && !inputs.some(input => input.parent === parent.id)) {
          inputs.push({ role: 'reference_' + parent.kind, parent: parent.id })
          if (parent.kind === 'image')
            candidates.push({ label: String(parent.data.label || parent.id), prompt: String(parent.data.prompt || '') })
        }
      }
    }
    if (kind === 'image' && candidates.length > 1) {
      const choices = inputs.filter(input => input.role === 'reference_image' && (input.parent || input.assetId))
      rankShotReferences(label + ' ' + String(data.prompt || ''), candidates).forEach((index, rank) => {
        choices[index]!.priority = rank
      })
    }
    // 爆款图复刻和商品套图的商品图不能被张数上限挤掉，否则成片会丢掉用户上传的商品。
    if (kind === 'image' && change.graph) {
      for (const input of inputs) {
        const name = String(change.graph.nodes.find(n => n.id === input.parent)?.data.label || '')
        if (name === '商品图' || name.startsWith('商品图'))
          input.priority = -2
        else if (name === '复刻图' || name.startsWith('复刻图'))
          input.priority = -1
      }
    }
    const params = data.params && typeof data.params === 'object' ? { ...data.params } : {}
    const item: DraftItem = { index, ...(node ? { node } : {}), kind, model: String(data.model || ''), label, params, inputs }
    const catalog = draftModels(models, item)
    const model = catalog.find(m => m.model === item.model) || catalog.find(m => m.model === fallback(kind)) || catalog[0]
    if (model)
      selectDraftModel(item, model)
    items.push(item)
  }
  changes.forEach((change, index) => {
    if (change.action === 'apply_graph')
      change.graph?.nodes.forEach(n => append(index, n.kind, n.data, n.id))
    else if (change.action === 'add_node')
      append(index, change.kind || '', change)
  })
  return items.length ? { items, page: Math.max(0, items.findIndex(row => row.kind === 'video')), review: false, retry: false } : undefined
}

/** 商品图和复刻图已经是用户上传的原图，不能再当成待生成镜头。 */
export function draftWithoutSlots(draft: AgentDraft | undefined, slots?: AgentReferences['slots']) {
  if (!draft || !slots?.length)
    return draft
  const skip = new Set(slots.map(slot => slot.node))
  const items = draft.items.filter(row => !row.node || !skip.has(row.node))
  if (items.length === draft.items.length)
    return draft
  return items.length
    ? { ...draft, items, page: Math.max(0, items.findIndex(row => row.kind === 'video')) }
    : undefined
}

/** 从失去用途的参考图往上找。只跳过因本次筛选才失去所有下游的图片，独立出图和共享素材保留。 */
function fitDraftGraph(graph: CanvasWorkflowGraph, edits: DraftItem[]) {
  const edges = graph.edges.filter(edge => !edits.some(row => row.node === edge.target
    && row.inputs.some(input => input.excluded && input.parent === edge.source)))
  if (edges.length === graph.edges.length)
    return graph

  const images = new Set(graph.nodes.filter(node => node.kind === 'image').map(node => node.id))
  const pending = graph.edges.filter(edge => !edges.includes(edge)).map(edge => edge.source)
  const unused = new Set<string>()
  while (pending.length) {
    const id = pending.pop()!
    if (!images.has(id) || unused.has(id) || edges.some(edge => edge.source === id && !unused.has(edge.target)))
      continue
    unused.add(id)
    for (const edge of edges) {
      if (edge.target === id)
        pending.push(edge.source)
    }
  }
  return {
    ...graph,
    nodes: graph.nodes.filter(node => !unused.has(node.id)),
    edges: edges.filter(edge => !unused.has(edge.target) && !unused.has(edge.source)),
  }
}

/** 保留原草稿供切换模型或重新勾选。计价、审查和落图使用同一份筛选结果。 */
export function activeDraftItems(draft: AgentDraft, changes: AssistChange[]) {
  const retained = new Map<number, Set<string>>()
  changes.forEach((change, index) => {
    if (change.action !== 'apply_graph' || !change.graph)
      return
    const graph = fitDraftGraph(change.graph, draft.items.filter(row => row.index === index))
    retained.set(index, new Set(graph.nodes.map(node => node.id)))
  })
  return draft.items.filter(row => !row.node || retained.get(row.index)?.has(row.node) !== false)
}

export function draftChanges(changes: AssistChange[], draft: AgentDraft, referencesOnly = false) {
  return changes.map((change, index) => {
    const edits = draft.items.filter(row => row.index === index)
    const first = edits[0]
    if (!first)
      return change
    if (!referencesOnly && change.action === 'add_node')
      return { ...change, model: first.model, params: { ...first.params } }
    if (change.action !== 'apply_graph' || !change.graph)
      return change
    const graph = fitDraftGraph(change.graph, edits)
    const nodes = referencesOnly ? graph.nodes : graph.nodes.map((n) => {
      const edit = edits.find(row => row.node === n.id)
      return edit ? { ...n, data: { ...n.data, model: edit.model, ...(Object.keys(edit.params).length ? { params: { ...edit.params } } : {}) } } : n
    })
    return { ...change, graph: { ...graph, nodes } }
  })
}

export function draftSpecs(row: DraftItem) {
  const { duration, ratio, resolution } = row.params
  return [row.model, ratio, resolution, Number(duration) > 0 && String(duration) + 's'].filter(Boolean).join(' · ')
}

export function draftPrice(items: DraftItem[], row: DraftItem, estimate?: ProductionBridge['estimate'], resolution?: string) {
  const params = resolution ? { ...row.params, resolution } : row.params
  return estimate?.(row.model, params, row.inputs.filter(input => !input.excluded).map(input => ({
    role: input.role,
    duration: input.parent ? Number(items.find(p => p.index === row.index && p.node === input.parent)?.params.duration) || 0 : input.duration,
  })))
}

export function draftBudget(rows: (number | undefined)[], audio: boolean[], review: number | undefined, retry: boolean) {
  if (review == null || rows.some(n => n == null || !Number.isFinite(n)))
    return
  const audit = audio.filter(v => !v).length * review
  const first = rows.reduce<number>((sum, n) => sum + n!, audit)
  const extra = retry ? rows.reduce<number>((sum, n, i) => audio[i] ? sum : sum + n!, audit) : 0
  return { first, extra, total: first + extra, audit }
}

// 只接受明确的规格修改。问价、复合创作意图交还给 Agent，绝不从文本触发生成。
export function editDraft(text: string, draft: AgentDraft, models: GenerationModel[], estimate?: ProductionBridge['estimate']) {
  const match = /^(?:请|帮我)?(?:把)?(?:第([一二三四五六七八九十]|\d+)个?镜头|全部(?:镜头)?)?(?:先|再)?(?:改成|换成|调成|换|用|改为|给我)?(\d{3,4}p|高清|便宜(?:一?点)?的?|最便宜的?|省积分)(?:看看效果|看看|预览|样片|版)?(?:其他不变)?$/i.exec(text.replace(/[，,。！!\s]/g, '').replace(/^太贵了/, ''))
  if (!match)
    return
  const videos = draft.items.filter(row => row.kind === 'video')
  const target = match[1]
  const idx = target ? (/^\d+$/.test(target) ? Number(target) - 1 : '一二三四五六七八九十'.indexOf(target)) : 0
  const selected = target ? videos.slice(idx, idx + 1) : videos
  if (!selected.length)
    return false
  const changes = selected.map((row) => {
    const model = models.find(m => m.model === row.model && m.priced)
    const choices = draftOptions(model).resolutions
    const wanted = match[2] === '高清' ? '1080P' : match[2]!
    if (/\d+p$/i.test(wanted))
      return choices.find(v => v.toLowerCase() === wanted.toLowerCase())
    const priced = choices.map(value => ({ value, price: draftPrice(draft.items, row, estimate, value) }))
    return priced.filter(v => v.price != null).sort((a, b) => a.price! - b.price!)[0]?.value
  })
  if (changes.some(v => !v))
    return false
  selected.forEach((row, i) => { row.params.resolution = changes[i] })
  draft.page = draft.items.indexOf(selected[0]!)
  return true
}

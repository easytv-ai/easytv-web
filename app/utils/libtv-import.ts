import type { CanvasGraph } from '~/types/creative'
import { isGraphOverLimit } from '~/utils/director/persist'

/**
 * 贴到 LibTV 画布页的浏览器控制台里运行。
 * 它只读取页面内存中的节点和连线，复制成 JSON，不改 LibTV。
 */
export const LIBTV_EXTRACT_SNIPPET = `(() => {
  var root = document.body
  var key = Object.keys(root).find(function (name) {
    return name.indexOf('__reactFiber') === 0 || name.indexOf('__reactInternalInstance') === 0
  })
  if (!key) return '没有找到画布数据。请先打开 LibTV 画布页，等画面出来后再运行。'
  var seen = new Set()
  var stack = [root[key]]
  var best = null
  while (stack.length) {
    var fiber = stack.pop()
    if (!fiber || seen.has(fiber)) continue
    seen.add(fiber)
    var props = fiber.memoizedProps
    if (props && Array.isArray(props.nodes) && Array.isArray(props.edges) && (!best || props.nodes.length > best.nodes.length))
      best = props
    if (fiber.child) stack.push(fiber.child)
    if (fiber.sibling) stack.push(fiber.sibling)
  }
  if (!best || !best.nodes.length) return '这页没有画布节点。'
  function textOf(value) {
    if (typeof value === 'string') return value
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) {
        if (typeof value[i] === 'string' && value[i]) return value[i]
        if (value[i] && typeof value[i] === 'object' && (value[i].url || value[i].src)) return value[i].url || value[i].src
      }
      return ''
    }
    if (value && typeof value === 'object') return value.url || value.src || ''
    return ''
  }
  var nodes = best.nodes.map(function (node) {
    var data = node.data || {}
    var params = data.params || {}
    var measured = node.measured || {}
    return {
      id: node.id,
      type: node.type,
      name: data.name || data.label || '',
      parentId: node.parentId || '',
      x: node.position ? node.position.x : 0,
      y: node.position ? node.position.y : 0,
      w: node.width || measured.width || data.contentWidth || 0,
      h: node.height || measured.height || data.contentHeight || 0,
      url: textOf(data.url),
      text: textOf(data.content) || textOf(data.text),
      prompt: typeof params.prompt === 'string' ? params.prompt : (typeof data.prompt === 'string' ? data.prompt : ''),
      ratio: params.ratio || params.aspect_ratio || params.aspectRatio || '',
      duration: params.duration || params.seconds || '',
      resolution: params.resolution || ''
    }
  })
  var edges = best.edges.map(function (edge) {
    return { id: edge.id, source: edge.source, target: edge.target }
  })
  var title = ((document.title || '').split(' - LibTV')[0] || '').split(' - ')[0].trim() || 'LibTV 画布'
  var json = JSON.stringify({ source: 'libtv', name: title, nodes: nodes, edges: edges })
  try {
    if (typeof copy === 'function') {
      copy(json)
      return '已复制 ' + nodes.length + ' 个节点、' + edges.length + ' 条连线。回到 EasyTV 粘贴导入。'
    }
  } catch (error) {}
  if (navigator.clipboard && navigator.clipboard.writeText)
    return navigator.clipboard.writeText(json).then(function () {
      return '已复制 ' + nodes.length + ' 个节点、' + edges.length + ' 条连线。回到 EasyTV 粘贴导入。'
    })
  return json
})()`

const TASK_FIELDS = ['taskId', 'taskStatus', 'taskProgress', 'taskError', 'assetId', 'refAssetId', 'styleAssetId', 'markAssetId', 'markInkAssetId', 'voiceAssetId', 'castAssetId', 'setAssetId']

export type LibtvImportResult =
  | { ok: true, name: string, graph: CanvasGraph }
  | { ok: false, reason: 'invalid' | 'empty' | 'too-big' }

type Loose = Record<string, any>

export function parseLibtvPaste(raw: string): LibtvImportResult {
  const payload = readPayload(raw)
  if (!payload)
    return { ok: false, reason: 'invalid' }
  const nodes = Array.isArray(payload.nodes) ? payload.nodes : null
  const edges = Array.isArray(payload.edges) ? payload.edges : null
  if (!nodes || !edges)
    return { ok: false, reason: 'invalid' }
  if (!nodes.length)
    return { ok: false, reason: 'empty' }
  const graph = looksLikeEasytv(nodes) ? keepEasytv(nodes, edges, payload.viewport) : fromLibtv(nodes, edges)
  if (!graph.nodes.length)
    return { ok: false, reason: 'empty' }
  if (isGraphOverLimit(graph))
    return { ok: false, reason: 'too-big' }
  return { ok: true, name: clipName(payload.name), graph }
}

function readPayload(raw: string): Loose | null {
  let text = raw.replace(/^\uFEFF/, '').trim()
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fenced?.[1])
    text = fenced[1].trim()
  if (!text)
    return null
  try {
    let value = JSON.parse(text) as unknown
    if (typeof value === 'string')
      value = JSON.parse(value)
    if (!value || typeof value !== 'object')
      return null
    const record = value as Loose
    const dumped = record.result?.value
    if (typeof dumped === 'string')
      return readPayload(dumped)
    if (record.graph && typeof record.graph === 'object') {
      return {
        name: record.name || record.graph.name,
        nodes: record.graph.nodes,
        edges: record.graph.edges,
        viewport: record.graph.viewport,
      }
    }
    return record
  }
  catch {
    return null
  }
}

function looksLikeEasytv(nodes: Loose[]) {
  return nodes.every(node => node?.type === 'easytv' || node?.type === 'group' || node?.data?.kind)
}

function keepEasytv(nodes: Loose[], edges: Loose[], viewport: unknown): CanvasGraph {
  const nextNodes = nodes.map(node => {
    const copy = { ...node, data: node.data ? { ...node.data } : node.data }
    if (copy.data && typeof copy.data === 'object') {
      for (const key of TASK_FIELDS)
        delete copy.data[key]
    }
    return copy
  })
  return {
    nodes: nextNodes,
    edges,
    viewport: isViewport(viewport) ? viewport : fitViewport(nextNodes),
  }
}

function fromLibtv(nodes: Loose[], edges: Loose[]): CanvasGraph {
  const prepared = nodes.map((node, index) => ({ node, index, id: nodeId(node, index) }))
  const seen = new Set<string>()
  for (const item of prepared) {
    if (seen.has(item.id))
      item.id = `${item.id}-${item.index}`
    seen.add(item.id)
  }
  const ids = new Set(prepared.map(item => item.id))
  const groupIds = new Set(prepared.filter(item => kindOf(item.node) === 'group').map(item => item.id))
  const flow = prepared.flatMap((item) => {
    const kind = kindOf(item.node)
    // LibTV 的剪辑预览时间线是空的，卡片点开不能播，导入时丢掉
    if (!kind || isEmptyClipPreview(item.node))
      return []
    const box = sizeOf(item.node, kind)
    const parentId = String(item.node.parentId || item.node.parentNode || '')
    const flowNode: Loose = {
      id: item.id,
      type: kind === 'group' ? 'group' : 'easytv',
      position: { x: round(point(item.node, 'x')), y: round(point(item.node, 'y')) },
      zIndex: kind === 'group' ? 0 : 1,
      style: { width: `${box.w}px`, height: `${box.h}px` },
      data: kind === 'group' ? groupData(item.node) : contentData(item.node, kind),
    }
    if (parentId && groupIds.has(parentId) && ids.has(parentId)) {
      flowNode.parentNode = parentId
      flowNode.extent = 'parent'
    }
    return [flowNode]
  })
  const flowIds = new Set(flow.map(node => node.id))
  const flowEdges = edges.flatMap((edge, index) => {
    const source = String(edge.source || '')
    const target = String(edge.target || '')
    if (!flowIds.has(source) || !flowIds.has(target))
      return []
    return [{
      id: String(edge.id || `e${index}`),
      source,
      target,
      sourceHandle: 'out',
      targetHandle: 'in',
      type: 'easytv',
    }]
  })
  return { nodes: flow, edges: flowEdges, viewport: fitViewport(flow) }
}

function isEmptyClipPreview(node: Loose) {
  const type = String(node.type || node.data?.type || '')
  if (type !== 'video-clip')
    return false
  return !(textField(node.url) || textField(node.data?.url))
}

function kindOf(node: Loose) {
  const type = String(node.type || node.data?.type || '')
  if (type === 'group')
    return 'group'
  if (type === 'image' || type === 'audio' || type === 'text')
    return type
  if (type === 'video' || type === 'video-clip')
    return 'video'
  return ''
}

function groupData(node: Loose) {
  const name = labelOf(node) || '分组'
  return { kind: 'group', label: name, color: '#ececee', layout: 'col', named: true }
}

function contentData(node: Loose, kind: string) {
  const name = labelOf(node) || kind
  const prompt = textField(node.prompt) || textField(node.data?.params?.prompt) || textField(node.data?.prompt)
  const text = textField(node.text) || textField(node.data?.content) || textField(node.data?.text)
  const url = textField(node.url) || textField(node.data?.url)
  const data: Loose = {
    kind,
    label: name,
    title: name,
    content: kind === 'text' ? (text || prompt) : url,
    prompt: prompt || (kind === 'text' ? text : ''),
    mode: 'idle',
  }
  const params = mediaParams(node)
  if (params && (kind === 'image' || kind === 'video'))
    data.params = params
  return data
}

function mediaParams(node: Loose) {
  const source = node.data?.params || node
  const params: Loose = {}
  const ratio = source.ratio || source.aspect_ratio || source.aspectRatio
  const resolution = source.resolution
  const duration = source.duration ?? source.seconds
  if (ratio)
    params.ratio = String(ratio)
  if (resolution)
    params.resolution = String(resolution)
  if (duration !== '' && duration != null && Number.isFinite(Number(duration)) && Number(duration) > 0)
    params.duration = Number(duration)
  return Object.keys(params).length ? params : null
}

function labelOf(node: Loose) {
  return textField(node.name) || textField(node.data?.name) || textField(node.data?.label)
}

function textField(value: unknown): string {
  if (typeof value === 'string')
    return value
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item)
        return item
      if (item && typeof item === 'object') {
        const url = (item as Loose).url || (item as Loose).src
        if (typeof url === 'string' && url)
          return url
      }
    }
  }
  if (value && typeof value === 'object') {
    const url = (value as Loose).url || (value as Loose).src
    if (typeof url === 'string')
      return url
  }
  return ''
}

function sizeOf(node: Loose, kind: string) {
  const measured = node.measured || {}
  const style = node.style || {}
  const data = node.data || {}
  const w = px(node.w) || px(node.width) || px(measured.width) || px(style.width) || px(data.contentWidth)
  const h = px(node.h) || px(node.height) || px(measured.height) || px(style.height) || px(data.contentHeight)
  return {
    w: Math.max(40, Math.round(w || (kind === 'text' ? 360 : 320))),
    h: Math.max(40, Math.round(h || 220)),
  }
}

function point(node: Loose, axis: 'x' | 'y') {
  if (typeof node[axis] === 'number')
    return node[axis]
  const position = node.position || {}
  return Number(position[axis]) || 0
}

function nodeId(node: Loose, index: number) {
  const id = node.id == null ? '' : String(node.id)
  return id || `n${index}`
}

function px(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value))
    return value
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function round(value: number) {
  return Math.round(value * 10) / 10
}

function clipName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : ''
  return (name || 'LibTV 画布').slice(0, 100)
}

function isViewport(value: unknown): value is { x: number, y: number, zoom: number } {
  if (!value || typeof value !== 'object')
    return false
  const box = value as Loose
  return [box.x, box.y, box.zoom].every(item => typeof item === 'number' && Number.isFinite(item))
}

function fitViewport(nodes: Loose[]) {
  const tops = nodes.filter(node => !node.parentNode)
  const list = tops.length ? tops : nodes
  const minX = Math.min(...list.map(node => Number(node.position?.x) || 0))
  const minY = Math.min(...list.map(node => Number(node.position?.y) || 0))
  const maxX = Math.max(...list.map(node => (Number(node.position?.x) || 0) + px(node.style?.width)))
  const span = Math.max(800, maxX - minX)
  const zoom = Math.max(0.08, Math.min(0.16, Math.round((1400 / span) * 100) / 100))
  return { x: Math.round(80 - minX * zoom), y: Math.round(80 - minY * zoom), zoom }
}

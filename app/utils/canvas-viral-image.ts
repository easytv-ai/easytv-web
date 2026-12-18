import { canvasFitMediaSize, canvasStageSize, type CanvasNodeKind } from './canvas-node-kinds'
import type { CanvasWorkflowGraph, WorkflowNode } from './canvas-workflow'

/** 成片模型按连线顺序看图。版式留下，原商品和它的文案、食材画面都换成商品图。 */
export const VIRAL_IMAGE_LEAD = '前面的图是复刻图，只保留版式和区块位置。后面的图是商品实物，商品的外形、颜色、材质、包装比例和细节必须与商品图一致，不能保留复刻图里的原商品。复刻图上的原商品名、口味、水果、品类和对应食材画面都要换成这个商品，不能留下原商品文案。参考图顺序以这句话为准。'

const VIRAL_IMAGE_COPY = '复刻图上的原商品名、口味、水果、品类和对应食材画面都要换成这个商品，不能留下原商品文案。'

type Labeled = { id: string, data?: { label?: string } }

export function viralImageRole(label: string): 'layout' | 'product' | 'result' | 'other' {
  const name = label.trim()
  if (name === '复刻结果' || name.startsWith('复刻结果'))
    return 'result'
  if (name === '复刻图' || name.startsWith('复刻图'))
    return 'layout'
  if (name === '商品图' || name.startsWith('商品图'))
    return 'product'
  return 'other'
}

const EDGE_RANK = { layout: 0, other: 1, product: 2 } as const

/** 只调整指向复刻结果的连线。其它图保持原顺序。 */
export function orderViralImageEdges<T extends { source: string, target: string }>(nodes: Labeled[], edges: T[]): T[] {
  const role = new Map(nodes.map(node => [node.id, viralImageRole(String(node.data?.label || ''))]))
  const results = new Set([...role].filter(([, kind]) => kind === 'result').map(([id]) => id))
  if (!results.size)
    return edges
  const incoming = edges.filter(edge => results.has(edge.target))
  if (!incoming.some(edge => role.get(edge.source) === 'layout') || !incoming.some(edge => role.get(edge.source) === 'product'))
    return edges
  const grouped = new Map<string, T[]>()
  for (const edge of incoming) {
    const list = grouped.get(edge.target) || []
    list.push(edge)
    grouped.set(edge.target, list)
  }
  for (const list of grouped.values())
    list.sort((a, b) => EDGE_RANK[role.get(a.source) === 'product' ? 'product' : role.get(a.source) === 'layout' ? 'layout' : 'other'] - EDGE_RANK[role.get(b.source) === 'product' ? 'product' : role.get(b.source) === 'layout' ? 'layout' : 'other'])
  const cursor = new Map<string, number>()
  const ordered = edges.map((edge) => {
    const list = grouped.get(edge.target)
    if (!list)
      return edge
    const index = cursor.get(edge.target) || 0
    cursor.set(edge.target, index + 1)
    return list[index]!
  })
  return ordered.every((edge, index) => edge === edges[index]) ? edges : ordered
}

export function viralImageResultPrompt(prompt: string) {
  let text = String(prompt || '').trim().replaceAll('只保留构图、文字、背景和装饰', '只保留版式和区块位置')
  if (!text)
    return VIRAL_IMAGE_LEAD
  if (!text.includes('不能保留复刻图里的原商品'))
    return `${VIRAL_IMAGE_LEAD}\n${text}`
  if (!text.includes('不能留下原商品文案'))
    text += `\n${VIRAL_IMAGE_COPY}`
  return text
}

const ROW_GAP = 80
const PLACE_ORDER = { product: 0, layout: 1, other: 2, result: 3 } as const

function cardBox(node: WorkflowNode) {
  const ratio = String(node.data?.params?.ratio || '')
  const matched = ratio.match(/^(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)$/)
  if (matched)
    return canvasFitMediaSize(Number(matched[1]), Number(matched[2]))
  const stage = canvasStageSize((node.kind || 'image') as CanvasNodeKind)
  return { w: stage?.w ?? 320, h: stage?.h ?? 180 }
}

/** 商品图、复刻图、复刻结果从左到右顶对齐，间距固定。 */
export function layoutViralImageNodes(nodes: WorkflowNode[]) {
  const ordered = nodes.map((node, index) => ({ node, index }))
    .sort((a, b) => PLACE_ORDER[viralImageRole(String(a.node.data?.label || ''))] - PLACE_ORDER[viralImageRole(String(b.node.data?.label || ''))] || a.index - b.index)
  let x = 0
  const at = new Map<string, { x: number, y: number, w: number, h: number }>()
  for (const { node } of ordered) {
    const box = cardBox(node)
    at.set(node.id, { x, y: 0, w: box.w, h: box.h })
    x += box.w + ROW_GAP
  }
  return nodes.map((node) => {
    const box = at.get(node.id)!
    if (node.x === box.x && node.y === box.y && node.width === box.w && node.height === box.h)
      return node
    return { ...node, x: box.x, y: box.y, width: box.w, height: box.h }
  })
}

/** 落图前校正爆款图复刻：版式在前、商品在后，结果提示词写明商品必须按商品图换，节点排成一行。不是这张图就原样返回。 */
export function prepareViralImageGraph(graph: CanvasWorkflowGraph): CanvasWorkflowGraph {
  const edges = orderViralImageEdges(graph.nodes, graph.edges || [])
  const roles = graph.nodes.map(node => viralImageRole(String(node.data?.label || '')))
  const viral = roles.includes('result') && roles.includes('layout') && roles.includes('product')
  if (!viral)
    return edges === (graph.edges || []) ? graph : { ...graph, edges }
  const results = new Set(graph.nodes.filter(node => viralImageRole(String(node.data?.label || '')) === 'result').map(node => node.id))
  const prompted = graph.nodes.map((node) => {
    if (!results.has(node.id))
      return node
    const prompt = viralImageResultPrompt(String(node.data?.prompt || ''))
    if (prompt === node.data?.prompt)
      return node
    return { ...node, data: { ...node.data, prompt } }
  })
  const nodes = layoutViralImageNodes(prompted)
  if (edges === (graph.edges || []) && nodes.every((node, index) => node === graph.nodes[index]))
    return graph
  return { ...graph, edges, nodes }
}

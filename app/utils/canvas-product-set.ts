import { canvasFitMediaSize, canvasStageSize, type CanvasNodeKind } from './canvas-node-kinds'
import type { CanvasWorkflowGraph, WorkflowEdge, WorkflowNode } from './canvas-workflow'

/** 成片模型按连线看商品图。套图里的商品必须是上传的那一件。 */
export const PRODUCT_SET_LEAD = '参考图是商品实物。商品的外形、颜色、材质、包装比例、logo 和包装上的字必须与商品图一致，不能换成另一件商品，也不能改款。参考图顺序以这句话为准。'

export const PRODUCT_SET_LABELS = ['商品主图', '细节特写', '使用场景', '卖点说明', '规格参数'] as const

type Labeled = { id: string, data?: { label?: string } }

export function productSetRole(label: string): 'product' | 'result' | 'other' {
  const name = label.trim()
  if (name === '商品图' || name.startsWith('商品图'))
    return 'product'
  if (PRODUCT_SET_LABELS.some(item => name === item || name.startsWith(`${item} `)))
    return 'result'
  return 'other'
}

export function isProductSetGraph(nodes: Labeled[]) {
  const roles = nodes.map(node => productSetRole(String(node.data?.label || '')))
  const labels = nodes.map(node => String(node.data?.label || ''))
  if (labels.some(label => label === '复刻图' || label.startsWith('复刻图') || label === '复刻结果' || label.startsWith('复刻结果')))
    return false
  return roles.includes('product') && roles.includes('result')
}

export function productSetResultPrompt(prompt: string) {
  const text = String(prompt || '').trim()
  if (!text)
    return PRODUCT_SET_LEAD
  if (text.includes('不能换成另一件商品'))
    return text
  return `${PRODUCT_SET_LEAD}\n${text}`
}

/** 每张商品图都连到每个套图结果，商品图按节点原顺序排在前面。 */
export function connectProductSetEdges(nodes: Labeled[], edges: WorkflowEdge[]): WorkflowEdge[] {
  const products = nodes.filter(node => productSetRole(String(node.data?.label || '')) === 'product')
  const results = nodes.filter(node => productSetRole(String(node.data?.label || '')) === 'result')
  if (!products.length || !results.length)
    return edges
  const resultIds = new Set(results.map(node => node.id))
  const rank = new Map(products.map((node, index) => [node.id, index]))
  const existing = new Map<string, WorkflowEdge>()
  for (const edge of edges) {
    if (resultIds.has(edge.target) && rank.has(edge.source))
      existing.set(`${edge.source}->${edge.target}`, edge)
  }
  const kept = edges.filter(edge => !resultIds.has(edge.target))
  const next = [...kept]
  for (const result of results) {
    for (const product of products)
      next.push(existing.get(`${product.id}->${result.id}`) || { source: product.id, target: result.id })
  }
  const grouped = new Map<string, WorkflowEdge[]>()
  for (const edge of next) {
    if (!resultIds.has(edge.target) || !rank.has(edge.source))
      continue
    const list = grouped.get(edge.target) || []
    list.push(edge)
    grouped.set(edge.target, list)
  }
  for (const list of grouped.values())
    list.sort((a, b) => (rank.get(a.source) ?? 0) - (rank.get(b.source) ?? 0))
  const cursor = new Map<string, number>()
  return next.map((edge) => {
    const list = grouped.get(edge.target)
    if (!list || !rank.has(edge.source))
      return edge
    const index = cursor.get(edge.target) || 0
    cursor.set(edge.target, index + 1)
    return list[index]!
  })
}

const ROW_GAP = 80
const RESULT_COLS = 4

function cardBox(node: WorkflowNode) {
  const ratio = String(node.data?.params?.ratio || '')
  const matched = ratio.match(/^(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)$/)
  if (matched)
    return canvasFitMediaSize(Number(matched[1]), Number(matched[2]))
  const stage = canvasStageSize((node.kind || 'image') as CanvasNodeKind)
  return { w: stage?.w ?? 320, h: stage?.h ?? 180 }
}

/** 商品图在左列，套图结果在右侧按行排开。 */
export function layoutProductSetNodes(nodes: WorkflowNode[]) {
  const products = nodes.filter(node => productSetRole(String(node.data?.label || '')) === 'product')
  const results = nodes.filter(node => productSetRole(String(node.data?.label || '')) === 'result')
  const others = nodes.filter(node => productSetRole(String(node.data?.label || '')) === 'other')
  const at = new Map<string, { x: number, y: number, w: number, h: number }>()
  let y = 0
  let productW = 0
  for (const node of products) {
    const box = cardBox(node)
    at.set(node.id, { x: 0, y, w: box.w, h: box.h })
    productW = Math.max(productW, box.w)
    y += box.h + ROW_GAP
  }
  const resultX = products.length ? productW + ROW_GAP : 0
  let col = 0
  let rowY = 0
  let rowH = 0
  let x = resultX
  for (const node of results) {
    const box = cardBox(node)
    if (col >= RESULT_COLS) {
      col = 0
      rowY += rowH + ROW_GAP
      rowH = 0
      x = resultX
    }
    at.set(node.id, { x, y: rowY, w: box.w, h: box.h })
    x += box.w + ROW_GAP
    rowH = Math.max(rowH, box.h)
    col++
  }
  let otherX = 0
  const otherY = Math.max(y, rowY + rowH) + (products.length || results.length ? ROW_GAP : 0)
  for (const node of others) {
    const box = cardBox(node)
    at.set(node.id, { x: otherX, y: otherY, w: box.w, h: box.h })
    otherX += box.w + ROW_GAP
  }
  return nodes.map((node) => {
    const box = at.get(node.id)
    if (!box)
      return node
    if (node.x === box.x && node.y === box.y && node.width === box.w && node.height === box.h)
      return node
    return { ...node, x: box.x, y: box.y, width: box.w, height: box.h }
  })
}

/** 落图前校正商品套图：商品原图连到每张套图结果，提示词写明商品必须按商品图出。不是这张图就原样返回。 */
export function prepareProductSetGraph(graph: CanvasWorkflowGraph): CanvasWorkflowGraph {
  if (!isProductSetGraph(graph.nodes))
    return graph
  const edges = connectProductSetEdges(graph.nodes, graph.edges || [])
  const results = new Set(graph.nodes.filter(node => productSetRole(String(node.data?.label || '')) === 'result').map(node => node.id))
  const prompted = graph.nodes.map((node) => {
    if (!results.has(node.id))
      return node
    const prompt = productSetResultPrompt(String(node.data?.prompt || ''))
    if (prompt === node.data?.prompt)
      return node
    return { ...node, data: { ...node.data, prompt } }
  })
  const nodes = layoutProductSetNodes(prompted)
  const sameEdges = edges.length === (graph.edges || []).length && edges.every((edge, index) => edge === (graph.edges || [])[index])
  if (sameEdges && nodes.every((node, index) => node === graph.nodes[index]))
    return graph
  return { ...graph, edges, nodes }
}

import type { WorkProcess } from '~/types/creative'
import type { ProcessNode } from './process-directory'
import { canvasMediaKindOfUrl } from './canvas-refs'
import { refAlias, REF_TOKEN_RE } from './canvas-autolink'
import { isMediaUrl, resolveMediaUrl } from './media'

// 连线隐藏只影响画布显示，参考素材始终按原始连线顺序读取。
export function processReferences(node: ProcessNode, graph: Pick<WorkProcess, 'nodes' | 'edges'>) {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const refs = new Map<string, { content: string, kind: 'image' | 'audio' | 'video', label?: string }>()
  function add(raw: string, kind?: string, label?: string) {
    if (!isMediaUrl(raw))
      return
    const content = resolveMediaUrl(raw)
    if (!refs.has(content))
      refs.set(content, { content, label, kind: kind === 'audio' || kind === 'video' ? kind : canvasMediaKindOfUrl(content) })
  }
  for (const edge of graph.edges) {
    if (edge.target !== node.id || edge.source === node.id)
      continue
    const upstream = byId.get(edge.source)
    if (upstream && ['image', 'panorama', 'video', 'audio'].includes(upstream.kind))
      add(upstream.content, upstream.kind, upstream.label || undefined)
  }
  add(node.ref_url)
  return [...refs.values()]
}

export function processPromptText(node: ProcessNode) {
  return (node.kind === 'text' ? node.content : node.prompt)?.trim() || ''
}

export function processPromptParts(prompt: string, references: ReturnType<typeof processReferences>) {
  const counts = { image: 0, video: 0, audio: 0 }
  const aliases = new Map(references.map(ref => [refAlias(ref.kind, ++counts[ref.kind]), ref]))
  return prompt.split(REF_TOKEN_RE).map((text, i) => {
    if (i % 2 === 0)
      return { text, token: false }
    const name = text.trim()
    const matches = references.filter(ref => ref.label === name)
    const media = matches.length ? (matches.length === 1 ? matches[0] : undefined) : aliases.get(name)
    return { text: name, token: true, media }
  })
}

// 卡片会随视口平移到左下角，始终给底部工具条留出空间。
export const processDockSpace = 60

/** 首排节点聚焦后组名也要留在视口内。节点坐标已经转换为画布绝对坐标。 */
export function processFocusZoom(node: ProcessNode, nodes: ProcessNode[], height: number, viewHeight: number) {
  if (node.kind === 'group')
    return 1.25
  const cardHeight = processPromptText(node) ? (node.kind === 'video' ? 244 : 216) : 0
  const available = viewHeight - cardHeight - processDockSpace - 42
  if (available < 100)
    return 1.25
  const parent = node.parent_id && nodes.find(n => n.id === node.parent_id)
  const firstRow = parent && !nodes.some(n => n.parent_id === parent.id && n.y < node.y)
  const inset = firstRow ? Math.max(0, node.y - parent.y) : 0
  return Math.min(1.25, available / Math.max(1, height + inset))
}

export function processPreviewPosition(
  rect: { x: number, y: number, width: number, height: number },
  area: { width: number, height: number },
  height: number,
) {
  const margin = 8
  const width = Math.min(660, Math.max(0, area.width - margin * 2))
  const left = Math.max(margin, Math.min(rect.x + (rect.width - width) / 2, area.width - width - margin))
  const below = rect.y + rect.height + 3
  const above = rect.y - height - 3
  const limit = area.height - height - processDockSpace
  const top = below <= limit ? below : above >= margin ? above : limit
  return { width: width + 'px', left: left + 'px', top: Math.max(margin, top) + 'px' }
}

import type { ComputedRef, InjectionKey } from 'vue'
import type { TaskInput } from '~/types/creative'
import type { CanvasFlowNode } from './canvas-group'
import type { CanvasRefRole, CanvasRefSupport } from './canvas-reference-support'
import { buildCameraPrompt } from './canvas-camera'
import { expandMarkTokens } from './canvas-mark'
import { cameraIdsInPrompt, type CanvasNodeData } from './canvas-node-kinds'
import { pickNodeParams } from './canvas-node-params'
import { normalizeTalkingData } from './canvas-talking'
import { canvasGenerationInputs, matrixInputs } from './canvas-task-inputs'

export type StaleReason = 'input' | 'upstream'

type InputMedia = {
  mode: string
  matrix?: boolean
  /** 固定提交时的模型能力，避免重开画布时依赖尚未加载的模型清单。 */
  roles?: CanvasRefRole[]
  maxCount?: CanvasRefSupport['maxCount']
  items: Array<{ assetId: number, role?: string }>
}

export type InputSnapshot = {
  at: number
  model: string
  prompt: string
  settings?: string
  media?: InputMedia
  /** 旧画布只记上游产物签名。 */
  upstream?: Array<{ id: string, sig: string }>
}

export const CANVAS_STALE_KEY: InjectionKey<ComputedRef<Record<string, StaleReason>>> = Symbol('canvas-stale')

/** FNV-1a 32 位：够短的稳定指纹，不追求抗碰撞 */
export function hashSignature(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(36)
}

/** 旧画布按资产 ID 识别素材，忽略任务编号和预览地址。 */
export function outputSignature(data?: Record<string, any> | null): string {
  if (data?.assetId && data.kind !== 'text')
    return `${data.assetId}||`
  const content = typeof data?.content === 'string' ? data.content : ''
  return content ? `||${content.length}|${hashSignature(content)}` : ''
}

export function makeInputSnapshot(input: {
  model?: string
  prompt?: string
  upstream: Array<{ id: string, data?: Record<string, any> | null }>
  at?: number
}) {
  return {
    at: input.at ?? Math.floor(Date.now() / 1000),
    model: String(input.model || ''),
    prompt: String(input.prompt || ''),
    upstream: input.upstream.map(item => ({ id: item.id, sig: outputSignature(item.data) })),
  }
}

/** 只比较节点保留的生成设置，跳过批量张数、一次性种子和展示字段。 */
function settingsSignature(data: CanvasNodeData) {
  const video = data.kind === 'video' || data.kind === 'director'
  const mode = video ? data.videoMode || data.params?.mode || 'reference' : undefined
  const talking = mode === 'talking' ? normalizeTalkingData(data.talking) : undefined
  const style = data.kind !== 'audio' && data.stylePreset
  const subjects = (data.subjectIds || []).slice(0, 4).map(id => [id, data.subjectVersions?.[id], data.subjectLooks?.[id]])
  return hashSignature(JSON.stringify([
    data.kind, pickNodeParams(data.params), mode, subjects,
    talking && { ...talking, script: talking.script.trim() },
    data.fxPreset || '', style && [style.id, style.prompt?.trim(), style.negative?.trim() || ''],
    data.kind !== 'audio' && buildCameraPrompt(data.camera),
    cameraIdsInPrompt(data.prompt).at(-1) || data.cameraMove || '',
  ]))
}

function inputPrompt(data: CanvasNodeData, connectedText: string) {
  const own = String(data.prompt || '').trim()
  const fallback = data.kind === 'audio' || data.videoMode === 'talking' ? '' : connectedText.trim()
  return expandMarkTokens(own || fallback, data.markElements)
}

export function generationSnapshot(
  data: CanvasNodeData,
  inputs: TaskInput[],
  mode: string,
  support: CanvasRefSupport | null,
  connectedText = '',
  at = Math.floor(Date.now() / 1000),
): InputSnapshot {
  return {
    at,
    model: data.model || '',
    prompt: inputPrompt(data, connectedText),
    settings: settingsSignature(data),
    media: {
      mode,
      ...(!support ? { matrix: true } : support.known ? { roles: [...support.roles], maxCount: support.maxCount } : {}),
      items: inputs.map(item => ({ assetId: item.asset_id, role: item.role })),
    },
  }
}

type GraphNode = { id: string, data?: any }
type GraphEdge = { source: string, target: string }

function liveInputs(data: CanvasNodeData, upstream: GraphNode[], media: InputMedia) {
  if (media.matrix) {
    const images = upstream.flatMap(node => node.data?.kind === 'image' && node.data.assetId ? [{ assetId: node.data.assetId }] : [])
    return matrixInputs(data, media.mode, images)
  }
  return canvasGenerationInputs(data, upstream as CanvasFlowNode[], media.mode, {
    known: !!media.roles,
    roles: new Set(media.roles),
    maxCount: media.maxCount || {},
  })
}

/** 服务端一稿多版在任务挂回节点时记录输入。 */
export function snapshotNodeInput(id: string, nodes: GraphNode[], edges: GraphEdge[], at?: number): InputSnapshot | null {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const data = byId.get(id)?.data
  if (!data)
    return null
  const upstream = edges.filter(edge => edge.target === id && edge.source !== id)
    .map(edge => byId.get(edge.source)).filter((item): item is GraphNode => Boolean(item))
  const mode = String(data.params?.mode || data.videoMode || '')
  const inputs = liveInputs(data, upstream, { mode, matrix: !!data.matrix, items: [] })
  return generationSnapshot(data, inputs, mode, data.matrix ? null : { known: false, roles: new Set(), maxCount: {} }, '', at)
}

export function inputSnapshotOf(data?: Record<string, any> | null): InputSnapshot | null {
  const raw = data?.inputSnapshot as InputSnapshot | undefined
  if (!raw || typeof raw.model !== 'string' || typeof raw.prompt !== 'string')
    return null
  if (raw.media) {
    if (typeof raw.settings !== 'string' || typeof raw.media.mode !== 'string' || !Array.isArray(raw.media.items) || (raw.media.roles != null && !Array.isArray(raw.media.roles)))
      return null
  }
  else if (!Array.isArray(raw.upstream))
    return null
  return raw
}

/** 旧签名 assetId|taskId|length|hash。只比较能从旧数据还原的引用，忽略任务、节点编号和重复引用。 */
function legacyInputs(signatures: string[], data: CanvasNodeData) {
  const mode = data.params?.mode || data.videoMode
  const assets = new Set<string>()
  const text: string[] = []
  for (const sig of signatures) {
    if (!sig || typeof sig !== 'string')
      continue
    const [asset, , length, hash] = sig.split('|')
    if (asset && asset !== '0')
      assets.add(asset)
    else if (!String(data.prompt || '').trim() && data.kind !== 'audio')
      text.push(`${length}|${hash}`)
  }
  let limit = assets.size
  if (mode === 't2v')
    limit = 0
  else if (mode === 'i2v')
    limit = 1
  else if (mode === 'fl2v' && data.previewSubmit !== 'first-last-prompt')
    limit = data.lastAssetId ? 1 : 2
  return [...text, ...[...assets].slice(0, limit)]
}

export function staleReason(input: {
  id: string
  data?: Record<string, any> | null
  upstream: GraphNode[]
  connectedText?: (id: string) => string
}): StaleReason | null {
  const data = input.data as CanvasNodeData | undefined
  if (!data || data.kind === 'text' || (!data.content && !data.assetId))
    return null
  const snap = inputSnapshotOf(data)
  if (!snap)
    return null
  if (snap.model.trim().toLowerCase() !== String(data.model || '').trim().toLowerCase())
    return 'input'
  if (!snap.media) {
    if (snap.prompt.trim() !== String(data.prompt || '').trim())
      return 'input'
    const before = legacyInputs((snap.upstream || []).map(item => item?.sig || ''), data)
    const now = legacyInputs(input.upstream.map(item => outputSignature(item.data)), data)
    return before.length === now.length && before.every((sig, i) => sig === now[i]) ? null : 'upstream'
  }

  const connected = !String(data.prompt || '').trim() && !snap.media.matrix ? input.connectedText?.(input.id) || '' : ''
  if (snap.settings !== settingsSignature(data))
    return 'input'
  if (snap.prompt !== inputPrompt(data, connected))
    return connected ? 'upstream' : 'input'
  const inputs = liveInputs(data, input.upstream, snap.media)
  const items = snap.media.items
  const matches = inputs.length === items.length && inputs.every((item, i) =>
    item.asset_id === items[i]?.assetId && item.role === items[i]?.role)
  return matches ? null : 'upstream'
}

/** 按连线顺序保留素材顺序，首尾帧互换会影响结果。 */
export function computeStaleMap(
  nodes: GraphNode[],
  edges: GraphEdge[],
  connectedText?: (id: string) => string,
): Record<string, StaleReason> {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const incoming = new Map<string, GraphNode[]>()
  for (const { source, target } of edges) {
    const node = byId.get(source)
    if (!node || source === target)
      continue
    const list = incoming.get(target) || []
    list.push(node)
    incoming.set(target, list)
  }
  const out: Record<string, StaleReason> = {}
  for (const node of nodes) {
    const reason = staleReason({ id: node.id, data: node.data, upstream: incoming.get(node.id) || [], connectedText })
    if (reason)
      out[node.id] = reason
  }
  return out
}

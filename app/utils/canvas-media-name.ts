import type { Asset, AssetNameInfo } from '~/types/creative'
import type { CanvasNodeData } from './canvas-node-kinds'
import { canvasNodeNumber } from './canvas-node-id'

export type NamedMedia = Pick<Asset, 'id' | 'name' | 'type' | 'user_id' | 'source' | 'duration' | 'created_at' | 'cover_url'> & AssetNameInfo
export const mediaKinds = new Set(['image', 'video', 'audio', 'panorama'])

export function mediaStem(name: string) {
  return name.trim().replace(/\.(?:jpe?g|png|gif|webp|avif|bmp|heic|heif|tiff?|svg|mp4|m4v|webm|mov|mkv|avi|mpeg|mpg|mp3|m4a|flac|ogg|aac|opus|wav)$/i, '') || name.trim()
}

export function versionTag(n?: number) {
  return n && n > 0 ? 'V' + String(n).padStart(2, '0') : ''
}

export function versionedName(name: string, n?: number) {
  return n ? name + ' · ' + versionTag(n) : name
}

export function assetBaseName(asset: Pick<Asset, 'name'> & AssetNameInfo) {
  return (!asset.name_manual && asset.node_name) || mediaStem(asset.name)
}

const machine = /^(?:GT\d{8}|seedance|easy[ -]?tv|qwen[ -]?image|veo[ -]?\d|kling[ -]?\d|https?:|data:|blob:)/i
const generic = /^(?:(?:图片|视频|音频|全景图)(?:节点)?|(?:image|audio|video)\s*(?:node)?)\s*\d+$/i
const words: Record<string, string> = { image: '图片', video: '视频', audio: '音频', panorama: '全景图' }
type MediaData = Partial<CanvasNodeData>

export function suggestedMediaName(data: MediaData, upstream = '', prompt = '', allowPrompt = true) {
  if (data.mediaName) return data.mediaName
  for (const value of [data.tag, data.label]) {
    const s = value?.trim()
    if (s && !machine.test(s) && !generic.test(s) && s !== data.model && s === mediaStem(s))
      return Array.from(s).slice(0, 40).join('')
  }
  if (upstream) {
    const move = data.cameraMoves?.[0] || data.cameraMove
    return Array.from([upstream, move].filter(Boolean).join(' · ')).slice(0, 40).join('')
  }
  if (!allowPrompt) return ''
  const text = prompt.trim().split(/[，。！？；,;!\n]/)[0]?.replace(/^(?:请(?:帮我)?|生成(?:一张|一段)?|画一张|制作一段)\s*/g, '').trim()
  return text && !machine.test(text) && !/^[{@<[]/.test(text) ? Array.from(text).slice(0, 14).join('') : ''
}

export function nodeMediaBase(id: string, data: MediaData, asset: NamedMedia | undefined, tr: (key: string) => string) {
  if (!mediaKinds.has(data.kind || '')) return ''
  if (asset && asset.source !== 'media')
    return assetBaseName(asset)
  if (data.tag && !machine.test(data.tag)) return tr(data.tag)
  const label = data.label?.trim() || ''
  if (!data.taskId && label && !generic.test(label) && !machine.test(label))
    return mediaStem(label)
  const name = suggestedMediaName(data)
  if (name) return name
  const number = canvasNodeNumber(id)?.index || Number(label.match(/\s(\d+)$/)?.[1])
  return number ? tr(words[data.kind!]!) + ' ' + String(number).padStart(2, '0') : ''
}

// 片段只跟踪展示名。明确记录来源的上传素材被替换后，保留原来的快照。
export function clipMediaName(clip: { assetId?: number, name: string, sourceNodeId?: string }, info: NamedMedia | undefined, canvas: number, nodes: Map<string, MediaData>, uniqueNode?: string) {
  const from = clip.sourceNodeId || uniqueNode
  const node = from && nodes.get(from)
  const alias = node && node.assetId === clip.assetId ? node.title?.trim() : ''
  const origin = info?.node_canvas_id === canvas && info.node_key ? nodes.get(info.node_key) : undefined
  const history = !info?.name_manual && (origin?.title?.trim() || (origin && info?.node_base))
  if (clip.sourceNodeId && (!node || node.assetId !== clip.assetId) && !history && !info?.node_version)
    return mediaStem(clip.name)
  if (alias || history) return versionedName(alias || history || '', info?.node_version)
  if (info) return versionedName(assetBaseName(info), info.node_version)
  return mediaStem(clip.name)
}

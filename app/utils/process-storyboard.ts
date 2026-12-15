import { isMediaUrl } from './media'
import type { ProcessNode } from './process-directory'

export type BoardKind = 'audio' | 'image' | 'video'

// 旧画布没有统一的图片类别字段，只采用明确的节点类型或节点、分组名称，不从提示词猜测。
function imageCategory(node: ProcessNode, group?: string) {
  if (node.kind === 'character')
    return 'character'
  if (node.kind === 'scene' || node.kind === 'panorama')
    return 'scene'
  for (const name of [node.label, group]) {
    if (!name)
      continue
    const matches = [
      /角色|人物|人设|人設|character|portrait/i.test(name) && 'character',
      /场景|場景|风景|風景|景观|scene|background/i.test(name) && 'scene',
      /道具|物品|物件|商品|\bprops?\b|\bobjects?\b/i.test(name) && 'object',
    ].filter(Boolean)
    if (matches.length === 1)
      return matches[0]
  }
  return 'other'
}

export function storyboardMedia(nodes: ProcessNode[]) {
  const groups = new Map(nodes.filter(n => n.kind === 'group').map(n => [n.id, n.label]))
  const media: { node: ProcessNode, kind: BoardKind, category: string }[] = []
  for (const node of nodes) {
    if (!isMediaUrl(node.content))
      continue
    if (node.kind === 'audio')
      media.push({ node, kind: 'audio', category: '' })
    else if (node.kind === 'video')
      media.push({ node, kind: 'video', category: node.media?.final ? 'final' : 'clip' })
    else if (['image', 'character', 'scene', 'panorama'].includes(node.kind))
      media.push({ node, kind: 'image', category: imageCategory(node, groups.get(node.parent_id || '')) || 'other' })
  }
  return media
}

export function storyboardDuration(node: ProcessNode) {
  const seconds = node.media?.duration || node.spec?.duration
  return seconds && seconds > 0 ? Math.max(1, Math.round(seconds)) : 0
}

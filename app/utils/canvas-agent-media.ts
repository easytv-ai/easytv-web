import { isVisionTextModel, type TextInputModel } from './image-input'
import type { AgentAsk, AgentImage, AgentMediaNode, AgentPlan, AgentReferences, AssistChange } from './canvas-assist'
import type { ChatEntryAttachment } from './chat-entry'

/** 自动匹配时不固定模型。首页草稿交给画布 Agent 后，视频也可以抽帧作为图片输入。 */
export function allowsChatAttachment(
  kind: ChatEntryAttachment['kind'],
  model: TextInputModel | null,
  options: { visionModel?: string | null, videoFrames?: boolean } = {},
) {
  if (model?.type !== 'text')
    return true
  if (model.input_modalities?.length) {
    return model.input_modalities.includes(kind)
      || (kind === 'video' && !!options.videoFrames && model.input_modalities.includes('image'))
  }
  const id = model.model.toLowerCase()
  const abilities = (model.abilities || []).join(' ').toLowerCase()
  if (kind === 'audio')
    return /omni|audio|transcribe/.test(id) || /audio|transcribe/.test(abilities)
  const vision = isVisionTextModel(model, options.visionModel)
    || /omni|vl|image/.test(id) || /vision|image/.test(abilities)
  if (kind === 'video')
    return /omni|video/.test(id) || /video/.test(abilities) || (!!options.videoFrames && vision)
  return vision
}

/** 旧服务或模型只返回文字时，仅为直接索要素材的回复补入口。 */
export function mediaRequest(text: string): AgentAsk | null {
  const line = text.split(/[。！？!?\n]/).map(part => part.trim()).find(part =>
    !/无需|不用|不必|不需要|不要|已上传|上传失败|如何上传|怎么上传|\b(?:already|without|don't|no need)\b/i.test(part)
    && /(?:请|麻烦|可以|能否|需要你|请你|方便|^)(?:先|再|给我|帮我|你|直接|\s)*(?:上传|提供|发给我|发来|发我|发一|补充).{0,32}(?:图片|照片|参考图|产品图|原图|正面照|视频|样片|素材图|图像|一张图)|\b(?:please |could you |can you |^)(?:upload|send|provide|share|attach)\b.{0,40}\b(?:image|photo|picture|video|clip)\b/i.test(part))
  if (!line)
    return null
  return { kind: /视频|样片|\b(?:video|clip)\b/i.test(line) ? 'video' : 'image', question: line.slice(0, 120), options: [] }
}

type Turn = {
  role: 'user' | 'assistant'
  images?: AgentImage[]
  memory?: AgentPlan['memory']
  resetContext?: boolean
  card?: unknown
}

/** 从当前会话回放，重试、切换标签、恢复历史时不依赖全局缓存。 */
export function agentContext(messages: Turn[]) {
  let memory: Turn['memory']
  let images: AgentImage[] | undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    const row = messages[i]!
    if (row.resetContext || row.card)
      break
    if (row.role === 'assistant')
      memory ??= row.memory
    else
      images ??= row.images
    if (memory && images)
      break
  }
  return { memory, images: images ?? [] }
}

/** 明确上传或引用优先。选中无关节点不沿用旧图，视频帧不会作为生成参考。 */
export function agentImages(uploads: AgentImage[], cited: string[], nodes: AgentMediaNode[], previous: AgentImage[], hasSelection: boolean) {
  const chosen = cited.length
    ? cited.map(id => nodes.find(node => node.id === id)).filter((node): node is AgentMediaNode => !!node)
    : uploads.length ? [] : nodes.filter(node => node.selected)
  const images = [...uploads, ...chosen.filter(node => node.kind === 'image')]
  if (!images.length && !cited.length && !hasSelection)
    return previous
  const unique = new Map<number, AgentImage>()
  for (const image of images) {
    if (image.assetId > 0 && image.url && !unique.has(image.assetId)) {
      unique.set(image.assetId, image.role
        ? { assetId: image.assetId, url: image.url, name: image.name, role: image.role }
        : { assetId: image.assetId, url: image.url, name: image.name })
    }
  }
  return [...unique.values()]
}

/** 模型只给目标名，不接受模型提供的素材 id 或 URL。旧协议只自动绑定唯一的新建起始镜头。 */
export function agentReferenceTargets(changes: AssistChange[], refs?: AgentReferences) {
  const targets = new Set<string>()
  if (!refs?.images.length || refs.targets?.length === 0)
    return targets
  const keys: string[] = []
  const visual = (kind?: string) => kind === 'image' || kind === 'video'
  for (const change of changes) {
    if (change.action === 'apply_graph' && change.graph) {
      const { nodes, edges } = change.graph
      const media = new Set(nodes.filter(node => visual(node.kind)).map(node => node.id))
      for (const id of media) {
        if (!edges.some(edge => edge.target === id && media.has(edge.source)))
          keys.push(id)
      }
    }
    else if (change.action === 'add_node' && visual(change.kind)) {
      keys.push(change.label || '')
    }
    else if (change.action === 'update_prompt' && visual(change.kind) && change.node_id && refs.targets) {
      keys.push(change.node_id)
    }
  }
  for (const key of keys) {
    if (refs.targets ? refs.targets.includes(key) && keys.indexOf(key) === keys.lastIndexOf(key) : keys.length === 1)
      targets.add(key)
  }
  return targets
}

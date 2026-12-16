import type { Connection } from '@vue-flow/core'
import { computed, nextTick, type Ref } from 'vue'
import { isContentNode, isNodeLocked, type CanvasFlowNode } from '~/utils/canvas-group'
import { isCanvasSourceAsset, type CanvasNodeData } from '~/utils/canvas-node-kinds'

/** false = 软同步，true = 强制覆盖，'append' = 追加到用户提示词末尾 */
export type CanvasConnectSyncMode = boolean | 'append'
export type CanvasConnectSyncResult = 'replaced' | 'appended' | null

export function canvasIsAutoConnectedPrompt(text: string) {
  return /^@图片\d/.test(text) || /@图片节点/.test(text) || /^@文本\d/.test(text)
}

/**
 * 上游文本改了，下游提示词怎么跟：
 * - 提示词是空的，或原样等于改之前的上游文本（连线自动填的）：换成当前上游文本；
 * - 提示词里整段带着改之前的那段上游文本（手拖连线追加的）：只换那一段，用户自己写的留着；
 * - 其余都是用户手写的：不动，返回 null。
 * 撤销 / 版本恢复把文本改回去时，提示词已随快照还原，落在「相等」或「手写」里，不会被再盖一次。
 */
export function canvasFollowPromptFromText(prompt: string, prev: string, next: string, joined: string, prevJoined: string = prev) {
  const current = String(prompt || '').trim()
  const filled = String(joined || '').trim()
  if (current === filled)
    return null
  if (!current || current === String(prevJoined || '').trim())
    return filled
  const was = String(prev || '').trim()
  if (!was)
    return null
  const at = current.indexOf(was)
  if (at < 0)
    return null
  const head = current.slice(0, at)
  const tail = current.slice(at + was.length)
  // 只认独占段落的那一份，免得上游只有一两个字时撞上用户手写内容里的同样字眼
  if ((head && !head.endsWith('\n')) || (tail && !tail.startsWith('\n')))
    return null
  const swapped = `${head}${String(next || '').trim()}${tail}`.replace(/\n{3,}/g, '\n\n').trim()
  return swapped === current ? null : swapped
}

/**
 * 连线后同步提示词 / 参考图，以及把选中节点按顺序串起来。
 */
export function useCanvasConnect(opts: {
  nodes: Ref<CanvasFlowNode[]>
  edges: Ref<Array<{ source: string, target: string }>>
  findNode: (id: string) => CanvasFlowNode | undefined
  updateNodeData: (id: string, patch: Record<string, unknown>) => void
  addEdges: (edge: any) => void
  defaultEdgeOptions: { type: string, animated: boolean }
  pushHistory: () => void
  nodePlainText: (node: CanvasFlowNode) => string
  /** 连线把上游文本追加进了提示词（连接选中等无自己提示入口的路径用）：提示可撤销 */
  onPromptAppended?: () => void
}) {
  // 按连线顺序建立双向邻接表，批量同步提示词和参考图时只扫一次全图。
  const neighbors = computed(() => {
    const byId = new Map<string, { id: string, outgoing: boolean }[]>()
    function append(id: string, other: string, outgoing: boolean) {
      const peer = { id: other, outgoing }
      const ids = byId.get(id)
      if (ids)
        ids.push(peer)
      else
        byId.set(id, [peer])
    }
    for (const { source, target } of opts.edges.value) {
      append(target, source, false)
      if (source !== target)
        append(source, target, true)
    }
    return byId
  })

  function neighborIds(id: string) {
    return neighbors.value.get(id)?.map(peer => peer.id) ?? []
  }

  // 原片 → 拉片文本是分析输出。文本再连向其他视频时仍是正常输入。
  function isAnalysisOutput(media: CanvasFlowNode | undefined, text: CanvasFlowNode | undefined) {
    return media?.data?.kind === 'video' && text?.data?.kind === 'text'
      && Boolean(text.data.viralAnalysis || text.data.tag === 'Timestamped prompts')
  }

  function isSourceAssetNode(node: CanvasFlowNode) {
    if (!isContentNode(node))
      return false
    const data = node.data
    if (isCanvasSourceAsset(data))
      return true
    // 旧画布曾把拉片正文同步进原片。只忽略完全相同的副本，保留手写提示词和生成记录。
    if (data.kind !== 'video' || !data.prompt?.trim() || !isCanvasSourceAsset({ ...data, prompt: '' }))
      return false
    return neighbors.value.get(node.id)?.some(({ id, outgoing }) => {
      const text = outgoing && opts.findNode(id)
      return text && isAnalysisOutput(node, text) && opts.nodePlainText(text) === data.prompt.trim()
    }) ?? false
  }

  function connectedImageNodes(mediaId: string) {
    const images: Array<CanvasFlowNode & { data: CanvasNodeData }> = []
    const seen = new Set<string>()
    for (const otherId of neighborIds(mediaId)) {
      if (seen.has(otherId))
        continue
      const other = opts.findNode(otherId)
      if (!other || !isContentNode(other) || other.data.kind !== 'image')
        continue
      seen.add(otherId)
      images.push(other)
    }
    return images.sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
  }

  /** 上游各文本节点的纯文本（按邻接顺序），追加模式按段去重要用到 */
  function connectedTextParts(mediaId: string, override?: { id: string, text: string }) {
    const parts: string[] = []
    const seen = new Set<string>()
    const media = opts.findNode(mediaId)
    for (const { id: otherId, outgoing } of neighbors.value.get(mediaId) ?? []) {
      if (seen.has(otherId))
        continue
      const other = opts.findNode(otherId)
      if (!other || !isContentNode(other) || other.data.kind !== 'text')
        continue
      if (outgoing && isAnalysisOutput(media, other))
        continue
      seen.add(otherId)
      const copy = override?.id === otherId ? override.text : opts.nodePlainText(other)
      if (copy)
        parts.push(copy)
    }
    return parts
  }

  function connectedTextPrompt(mediaId: string) {
    return connectedTextParts(mediaId).join('\n\n')
  }

  function isAutoConnectedPrompt(text: string) {
    return canvasIsAutoConnectedPrompt(text)
  }

  function attachConnectedImages(mediaId: string, force = false) {
    const media = opts.findNode(mediaId)
    if (!media || !isContentNode(media))
      return
    if (media.data.kind !== 'video' && media.data.kind !== 'director')
      return
    const images = connectedImageNodes(mediaId).filter(node => node.data.assetId && node.data.content?.trim())
    if (!images.length)
      return
    const first = images[0]
    const last = images.length > 1 ? images[images.length - 1] : null
    const patch: Record<string, unknown> = {}
    if (first && (force || !media.data.refAssetId)) {
      patch.refAssetId = first.data.assetId
      patch.refUrl = first.data.content
    }
    if (last && last.id !== first?.id && (force || !media.data.lastAssetId)) {
      patch.lastAssetId = last.data.assetId
      patch.lastUrl = last.data.content
    }
    if (Object.keys(patch).length)
      opts.updateNodeData(mediaId, patch)
  }

  function mediaMatches(peer: CanvasNodeData, assetId?: number, url?: string) {
    const stored = String(url || '').trim()
    const content = String(peer.content || '').trim()
    const id = Number(assetId) || 0
    const peerId = Number(peer.assetId) || 0
    if (id > 0 && peerId > 0 && id === peerId)
      return true
    return Boolean(stored && content && stored === content)
  }

  /**
   * 连线时会把上游图片抄进接收节点的参考 / 尾帧。
   * 剪断那条线时清掉这份抄来的字段；节点上自己上传的参考（refItems）留着。
   */
  function detachCopiedRef(mediaId: string, peerId: string) {
    const media = opts.findNode(mediaId)
    const peer = opts.findNode(peerId)
    if (!media || !isContentNode(media) || !peer || !isContentNode(peer))
      return
    if ((media.data.kind !== 'video' && media.data.kind !== 'director') || peer.data.kind !== 'image')
      return
    const uploads = Array.isArray(media.data.refItems) ? media.data.refItems : []
    const uploaded = uploads.some(item => mediaMatches(peer.data, item.assetId, item.url))
    const patch: Record<string, unknown> = {}
    if (!uploaded && mediaMatches(peer.data, media.data.refAssetId, media.data.refUrl)) {
      patch.refAssetId = undefined
      patch.refUrl = ''
    }
    if (mediaMatches(peer.data, media.data.lastAssetId, media.data.lastUrl)) {
      patch.lastAssetId = undefined
      patch.lastUrl = ''
    }
    if (Object.keys(patch).length)
      opts.updateNodeData(mediaId, patch)
  }

  /** 剪断一条线：接收端如果抄了这条线的图片，参考和尾帧一起去掉 */
  function detachLinkedRef(edge: { source: string, target: string }) {
    detachCopiedRef(edge.target, edge.source)
    detachCopiedRef(edge.source, edge.target)
  }

  /**
   * 同步模式：
   * - false（软同步）：下游提示词为空或本来就是自动写入的才填；
   * - true（强制）：上游文本直接盖掉下游提示词（程序化自动连线用）；
   * - 'append'（手拖连线）：用户写过的提示词不盖，把还没出现在里面的上游文本追加到末尾。
   */
  function syncConnectedPrompt(mediaId: string, mode: CanvasConnectSyncMode = false): CanvasConnectSyncResult {
    const media = opts.findNode(mediaId)
    if (!media || !isContentNode(media))
      return null
    const kind = media.data.kind
    if (kind !== 'image' && kind !== 'video' && kind !== 'director')
      return null
    const force = mode === true
    const parts = connectedTextParts(mediaId)
    const next = parts.join('\n\n')
    const raw = String(media.data.prompt || '')
    const current = raw.trim()
    let result: CanvasConnectSyncResult = null
    if (next) {
      if (!current || isAutoConnectedPrompt(current)) {
        if (current !== next) {
          opts.updateNodeData(mediaId, { prompt: next })
          result = 'replaced'
        }
      }
      else if (mode === 'append') {
        const missing = parts.filter(part => !current.includes(part))
        if (missing.length) {
          opts.updateNodeData(mediaId, { prompt: `${raw.trimEnd()}\n\n${missing.join('\n\n')}` })
          result = 'appended'
        }
      }
      else if (force && current !== next) {
        opts.updateNodeData(mediaId, { prompt: next })
        result = 'replaced'
      }
    }
    else if (current && isAutoConnectedPrompt(current)) {
      opts.updateNodeData(mediaId, { prompt: '' })
      result = 'replaced'
    }
    if (kind === 'video' || kind === 'director')
      attachConnectedImages(mediaId, force)
    return result
  }

  /** 文本节点正文变了：连着的图 / 视频提示词按 canvasFollowPromptFromText 跟着改；锁定的节点不动 */
  function followConnectedText(textId: string, prev: string, next: string) {
    const text = opts.findNode(textId)
    for (const { id: mediaId, outgoing } of neighbors.value.get(textId) ?? []) {
      const media = opts.findNode(mediaId)
      if (!media || !isContentNode(media))
        continue
      if (!outgoing && isAnalysisOutput(media, text))
        continue
      const kind = media.data.kind
      if (kind !== 'image' && kind !== 'video' && kind !== 'director')
        continue
      if (isNodeLocked(media, opts.nodes.value))
        continue
      const patched = canvasFollowPromptFromText(
        String(media.data.prompt || ''),
        prev,
        next,
        connectedTextPrompt(mediaId),
        connectedTextParts(mediaId, { id: textId, text: prev }).join('\n\n'),
      )
      if (patched === null)
        continue
      opts.updateNodeData(mediaId, { prompt: patched })
    }
  }

  /**
   * 连一条线并同步两端提示词。缺省 force（程序化自动连线：上游文本直接盖下游提示词）；
   * 手拖连线等用户手势传 `{ mode: 'append' }`，用户写过的提示词只追加不盖；
   * 「从画布添加参考」这类只是补一条参考线的入口传 `{ force: false }`，只在下游提示词为空或本来就是自动同步的时才填。
   * 两端任一锁定（含父组锁定）时不连线，返回 null；allowLocked 跳过这道检查。
   * 返回两端里最"重"的同步结果：有一端追加了就是 'appended'，方便调用方提示可撤销。
   */
  function linkNodes(connection: Connection, linkOpts: { force?: boolean, mode?: 'append', allowLocked?: boolean, onLater?: (result: CanvasConnectSyncResult) => void } = {}): CanvasConnectSyncResult {
    // 两端任一锁定就不连：连线会把上游文本 / 参考图同步进另一端，等于改了锁定节点。
    // allowLocked 只给「用户自己发起、往新落的节点上接线」的入口（对话落图、跟练搭图）用。
    if (!linkOpts.allowLocked && connectionLocked(connection.source, connection.target))
      return null
    const mode: CanvasConnectSyncMode = linkOpts.mode === 'append' ? 'append' : (linkOpts.force ?? true)
    opts.addEdges({
      ...connection,
      id: `e-${connection.source}-${connection.target}-${Date.now()}`,
      ...opts.defaultEdgeOptions,
    })
    const ends = [connection.target, connection.source].filter((id): id is string => Boolean(id))
    const strongest = (results: CanvasConnectSyncResult[]): CanvasConnectSyncResult =>
      results.includes('appended') ? 'appended' : results.includes('replaced') ? 'replaced' : null
    const now = strongest(ends.map(id => syncConnectedPrompt(id, mode)))
    // vue-flow 的 addEdges 走变更队列，这一刻 edges 里往往还没有这条线（同步那次什么都没做）：
    // 下一拍再同步一次，结果交给 onLater（追加成功要提示可撤销）
    nextTick(() => {
      const later = strongest(ends.map(id => syncConnectedPrompt(id, mode)))
      if (later || now)
        linkOpts.onLater?.(later || now)
    })
    return now
  }

  function connectionLocked(sourceId?: string | null, targetId?: string | null) {
    const list = opts.nodes.value
    return isNodeLocked(opts.findNode(sourceId || ''), list) || isNodeLocked(opts.findNode(targetId || ''), list)
  }

  function isValidConnection(connection: Connection) {
    if (!connection.source || !connection.target || connection.source === connection.target)
      return false
    // 只有右侧出口 → 左侧入口。左侧对左侧会把拖动起点当成接收端，参考记反
    if (connection.sourceHandle !== 'out' || connection.targetHandle !== 'in')
      return false
    return !connectionLocked(connection.source, connection.target)
  }

  function connectSelected() {
    const picked = opts.nodes.value.filter(node => (node as { selected?: boolean }).selected)
    if (picked.length < 2)
      return
    let linked = false
    for (let i = 0; i < picked.length - 1; i++) {
      const source = picked[i]
      const target = picked[i + 1]
      if (!source || !target || source.id === target.id)
        continue
      if (connectionLocked(source.id, target.id))
        continue
      if (opts.edges.value.some(edge => edge.source === source.id && edge.target === target.id))
        continue
      linked = true
      linkNodes({
        source: source.id,
        target: target.id,
        sourceHandle: 'out',
        targetHandle: 'in',
      }, {
        mode: 'append',
        onLater: (result) => {
          if (result !== 'appended')
            return
          opts.pushHistory()
          opts.onPromptAppended?.()
        },
      })
    }
    if (linked)
      opts.pushHistory()
  }

  return {
    neighborIds,
    isSourceAssetNode,
    connectedImageNodes,
    connectedTextParts,
    connectedTextPrompt,
    isAutoConnectedPrompt,
    attachConnectedImages,
    detachLinkedRef,
    syncConnectedPrompt,
    followConnectedText,
    linkNodes,
    isValidConnection,
    connectSelected,
  }
}

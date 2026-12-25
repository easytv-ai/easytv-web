import { computed, provide, ref, shallowRef, watch, type InjectionKey, type Ref } from 'vue'
import { isContentNode, type CanvasFlowNode } from '~/utils/canvas-group'
import { canvasNodeMediaUrl } from '~/utils/canvas-refs'
import { probeMediaDuration } from '~/utils/canvas-video-frame'
import { isMediaUrl, resolveMediaUrl } from '~/utils/media'
import { arrangeClips, fitLayers, type EditLayer, type EditClip } from '~/utils/canvas-timeline'
import { createTimelineFrames } from '~/utils/canvas-timeline-frames'
import type { Asset } from '~/types/creative'
import { useCanvasAssetSource } from './useCanvasAssetSource'
import { newClipId } from '~/utils/timeline'
import type { useCanvasMediaNames } from './useCanvasMediaNames'
import { mediaStem, versionedName } from '~/utils/canvas-media-name'

type Source = Pick<Asset, 'name' | 'url'> & { id?: number, type: string, sourceNodeId?: string }
export type TimelineResource = { asset: Source, nodeId?: string, fromLibrary?: false } | { asset: Asset, nodeId?: never, fromLibrary: true }
export type TimelineMediaSource = 'canvas' | 'library' | 'timeline'

export const TIMELINE_KEY: InjectionKey<ReturnType<typeof useCanvasTimeline>> = Symbol('canvas-timeline')

export function useCanvasTimeline(opts: {
  names: ReturnType<typeof useCanvasMediaNames>
  media: () => CanvasFlowNode[]
  find: (id: string) => CanvasFlowNode | undefined
  blocked: (id: string) => boolean
  select: (id: string) => void
  subtitles: () => { id: string, label: string, content: string }[]
  transcribe: (id: string, index: number) => void
  commit: (id: string, clips: EditClip[], layers: EditLayer[]) => void
  link: (source: string, target: string) => void
  render: (id: string, clips: EditClip[]) => void
  notify: (message: string, color?: 'neutral' | 'error') => void
  canUndo: Ref<boolean>
  canRedo: Ref<boolean>
  undo: () => void
  redo: () => void
  running: Ref<boolean>
}) {
  const { t } = useI18n()
  const source = useCanvasAssetSource()
  const active = ref('')
  const loading = ref('')
  const host = shallowRef<HTMLElement | null>(null)
  const editable = (id: string) => {
    const node = opts.find(id)
    return isContentNode(node) && node.data.kind === 'timeline' && !node.hidden && !opts.blocked(id) ? node : null
  }
  const current = computed(() => active.value && editable(active.value))
  watch(current, (node) => {
    if (!node)
      active.value = ''
  })

  function open(id: string) {
    if (!editable(id))
      return
    active.value = id
    opts.select(id)
  }

  function change(id: string, clips: EditClip[], layers?: EditLayer[]) {
    const node = editable(id)
    if (node)
      opts.commit(id, clips, fitLayers(layers ?? node.data.editLayers ?? [], arrangeClips(clips).total))
  }

  async function append(id: string, inputs: Array<TimelineResource | File>, overlayAt?: number) {
    if (!editable(id) || loading.value)
      return
    loading.value = id
    const clips: EditClip[] = []
    const extra: EditLayer[] = []
    const sounds: { asset: Source, duration: number, nodeId?: string }[] = []
    const links = new Set<string>()
    let failed = false
    try {
      // 侧栏点击、批量添加和拖入都要先核验并暂存库里的资产。
      const ids = inputs.flatMap(input => !(input instanceof File) && input.fromLibrary ? [input.asset.id] : [])
      if (ids.length && !await source.hold(ids))
        return
      for (const input of inputs) {
        if (!editable(id))
          return
        try {
          const file = input instanceof File
          if (file && !/^(video|image|audio)\//.test(input.type))
            throw new Error()
          const asset: Source | undefined = file ? (await source.upload(input))?.data : input.asset
          if (!asset || (asset.type !== 'video' && asset.type !== 'image' && asset.type !== 'audio') || !isMediaUrl(asset.url) || /^(blob|data):/i.test(asset.url))
            throw new Error()
          const duration = asset.type === 'image' ? 3 : await probeMediaDuration(resolveMediaUrl(asset.url), 12000)
          if (!duration)
            throw new Error()
          const node = editable(id)
          if (!node) return
          if (asset.type === 'audio') {
            sounds.push({ asset, duration, nodeId: file ? undefined : input.nodeId })
            continue
          }
          const sourceNodeId = file ? undefined : input.nodeId || asset.sourceNodeId
          const clip: EditClip = { kind: asset.type, name: mediaStem(asset.name), url: asset.url, assetId: asset.id, sourceNodeId, duration, start: 0, end: duration }
          const total = overlayAt === undefined ? 0 : arrangeClips(node.data.editClips || []).total
          if (overlayAt !== undefined && total) {
            const at = overlayAt < total - 0.1 ? overlayAt : 0
            extra.push({ kind: 'overlay', id: newClipId(), at, length: Math.min(total - at, duration), clip, x: 0.95, y: 0.08, size: 0.34, volume: 0 })
          }
          else
            clips.push(clip)
          if (!file && input.nodeId)
            links.add(input.nodeId)
        }
        catch {
          failed = true
        }
      }
      const node = editable(id)
      if (!node) return
      // 同批拖入画面和音频时，按最终主轨时长放置音频，文件顺序不影响结果。
      const main = [...(node.data.editClips || []), ...clips]
      const total = arrangeClips(main).total
      const at = overlayAt !== undefined && overlayAt < total - 0.1 ? overlayAt : 0
      for (const { asset, duration, nodeId } of sounds) {
        if (!total) {
          failed = true
          break
        }
        extra.push({ kind: 'sound', id: newClipId(), at, length: Math.min(total - at, duration), duration, volume: 0.5, name: mediaStem(asset.name), source: { url: asset.url, assetId: asset.id, sourceNodeId: nodeId || asset.sourceNodeId } })
        if (nodeId) links.add(nodeId)
      }
      if (clips.length || extra.length) {
        for (const from of links)
          opts.link(from, id)
        change(id, main, [...(node.data.editLayers || []), ...extra])
      }
      if (failed)
        opts.notify(t('canvas.timeline.readError'), 'error')
    }
    finally {
      loading.value = ''
    }
  }

  function fromNodes(id: string, nodes: CanvasFlowNode[]) {
    open(id)
    return append(id, nodes.filter(isContentNode).map(node => ({
      nodeId: node.id,
      asset: {
        id: node.data.assetId, type: node.data.kind,
        url: canvasNodeMediaUrl(node), name: nodeName(node),
      },
    })))
  }

  function nodeName(node: CanvasFlowNode) {
    if (!isContentNode(node)) return ''
    return versionedName(opts.names.name(node.id, node.data), opts.names.cache.get(node.data.assetId || 0)?.node_version)
  }
  // The canvas list follows live nodes, even when a removed source is still used by a cut.
  const resources = computed(() => opts.media().filter(isContentNode).map(node => ({
    nodeId: node.id,
    asset: { id: node.data.assetId, type: node.data.kind, url: canvasNodeMediaUrl(node), name: nodeName(node) },
  })))
  const editor = { ...opts, frames: createTimelineFrames(), resources, host, editable, active, loading, open, append, fromNodes, change }
  provide(TIMELINE_KEY, editor)
  return editor
}

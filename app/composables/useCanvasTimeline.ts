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

type Source = Pick<Asset, 'name' | 'url'> & { id?: number, type: string }
export type TimelineResource = { asset: Source, nodeId?: string }

export const TIMELINE_KEY: InjectionKey<ReturnType<typeof useCanvasTimeline>> = Symbol('canvas-timeline')

export function useCanvasTimeline(opts: {
  media: () => CanvasFlowNode[]
  find: (id: string) => CanvasFlowNode | undefined
  blocked: (id: string) => boolean
  select: (id: string) => void
  pick: (receive: (assets: Asset[]) => void, audio?: boolean) => void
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
    const links = new Set<string>()
    let failed = false
    try {
      for (const input of inputs) {
        if (!editable(id))
          return
        try {
          const file = input instanceof File
          if (file && !/^(video|image|audio)\//.test(input.type))
            throw new Error()
          const asset = file ? (await source.upload(input))?.data : input.asset
          if (!asset || (asset.type !== 'video' && asset.type !== 'image' && asset.type !== 'audio') || !isMediaUrl(asset.url) || /^(blob|data):/i.test(asset.url))
            throw new Error()
          const duration = asset.type === 'image' ? 3 : await probeMediaDuration(resolveMediaUrl(asset.url), 12000)
          if (!duration)
            throw new Error()
          const node = editable(id)
          if (!node) return
          const total = arrangeClips(node.data.editClips || []).total
          const at = overlayAt !== undefined && overlayAt < total - 0.1 ? overlayAt : 0
          if (asset.type === 'audio') {
            if (!total) throw new Error()
            extra.push({ kind: 'sound', id: newClipId(), at, length: Math.min(total - at, duration), duration, volume: 0.5, name: asset.name, source: { url: asset.url, assetId: asset.id } })
          }
          else {
            const clip: EditClip = { kind: asset.type, name: asset.name, url: asset.url, assetId: asset.id, duration, start: 0, end: duration }
            if (overlayAt !== undefined && total)
              extra.push({ kind: 'overlay', id: newClipId(), at, length: Math.min(total - at, duration), clip, x: 0.95, y: 0.08, size: 0.34, volume: 0 })
            else
              clips.push(clip)
          }
          if (!file && input.nodeId)
            links.add(input.nodeId)
        }
        catch {
          failed = true
        }
      }
      const node = editable(id)
      if (node && (clips.length || extra.length)) {
        for (const from of links)
          opts.link(from, id)
        change(id, [...(node.data.editClips || []), ...clips], [...(node.data.editLayers || []), ...extra])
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
        url: canvasNodeMediaUrl(node), name: node.data.title || node.data.label,
      },
    })))
  }

  function pick(id: string, audio = false, at?: number) {
    open(id)
    if (editable(id))
      opts.pick(assets => void append(id, assets.map(asset => ({ asset })), at), audio)
  }

  // The canvas list follows live nodes, even when a removed source is still used by a cut.
  const resources = computed(() => opts.media().filter(isContentNode).map(node => ({
    nodeId: node.id,
    asset: { id: node.data.assetId, type: node.data.kind, url: canvasNodeMediaUrl(node), name: node.data.title || node.data.label },
  })))
  const editor = { ...opts, frames: createTimelineFrames(), resources, host, editable, active, loading, open, pick, append, fromNodes, change }
  provide(TIMELINE_KEY, editor)
  return editor
}

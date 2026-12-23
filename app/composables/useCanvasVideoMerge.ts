import type { Ref } from 'vue'
import assetApi from '~/api/asset'
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import type { CanvasMediaSpawnLayout } from '~/composables/useCanvasMediaJobs'
import { absPosition, isContentNode, type CanvasFlowNode } from '~/utils/canvas-group'
import { canvasMergeRunning, publishMergeProgress, trackMergeUpload } from '~/utils/canvas-merge-state'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'
import {
  mergeResultOrigin,
  MergeVideoError,
  type MergeVideoClip,
} from '~/utils/canvas-video-merge'
import { resolveMediaUrl } from '~/utils/media'
import type { EditClip, EditLayer } from '~/utils/canvas-timeline'

/**
 * 多选视频一键拼接：浏览器 ffmpeg 出片后先落到画布，再后台上传进资产。
 * 剪辑器导出时还需合成独立画面、字幕及音轨。
 */
export function useCanvasVideoMerge(opts: {
  canvasId?: () => number
  nodes: Ref<CanvasFlowNode[]>
  findNode: (id: string) => CanvasFlowNode | undefined
  spawnMediaNode: (
    from: CanvasFlowNode & { data: CanvasNodeData },
    kind: 'image' | 'video' | 'audio',
    tag: string,
    label: string,
    layout?: CanvasMediaSpawnLayout,
  ) => CanvasFlowNode
  addEdges: (edge: { id: string, source: string, target: string, sourceHandle: string, targetHandle: string }) => void
  updateNodeData: (id: string, data: Partial<CanvasNodeData>) => void
  pushHistory: () => void
  notify: (title: string, color?: 'neutral' | 'error') => void
  t: (key: string, params?: Record<string, unknown>) => string
  blocked?: () => boolean
}) {
  const canvasSource = useCanvasAssetSource(opts.canvasId)
  const running = canvasMergeRunning

  function failText(error: unknown) {
    if (error instanceof MergeVideoError) {
      if (error.code === 'load')
        return opts.t('canvas.merge.loadFail')
      if (error.code === 'fetch')
        return opts.t('canvas.merge.fetchFail', { status: error.detail ?? '' })
      if (error.code === 'read')
        return opts.t('canvas.merge.unreadable', { n: error.detail ?? '' })
      if (error.code === 'encode')
        return opts.t('canvas.merge.encodeFail')
      if (error.code === 'needTwo')
        return opts.t('canvas.merge.needTwo')
      if (error.code === 'browser')
        return opts.t('canvas.merge.browserOnly')
      if (error.code === 'noAudio')
        return opts.t('canvas.videoTool.noAudio')
    }
    return error instanceof Error && error.message ? error.message : opts.t('canvas.merge.fail')
  }

  async function mergeClips(clips: MergeVideoClip[], stillCurrent?: () => boolean, timeline?: EditClip[], layers: EditLayer[] = []) {
    if (running.value || opts.blocked?.())
      return
    if (timeline ? !timeline.length : clips.length < 2) {
      opts.notify(opts.t('canvas.merge.needTwo'), 'error')
      return
    }
    const anchor = opts.findNode(clips[0]!.id)
    if (!isContentNode(anchor) || anchor.data.kind !== (timeline ? 'timeline' : 'video'))
      return
    running.value = true
    publishMergeProgress({ phase: 'loading', progress: 0 })
    let blobUrl = ''
    try {
      const canvas = await canvasSource.ensure()
      if (!canvas) throw new Error(opts.t('保存失败'))
      const { mergeVideoBlobs, renderTimeline } = await import('~/utils/canvas-video-merge.ffmpeg')
      const blob = timeline
        ? await renderTimeline(timeline.map(item => ({ ...item, url: resolveMediaUrl(item.url) })), publishMergeProgress, layers)
        : await mergeVideoBlobs(clips.map(item => resolveMediaUrl(item.url)), publishMergeProgress)
      if (opts.canvasId?.() !== canvas || (stillCurrent && !stillCurrent()))
        return
      blobUrl = URL.createObjectURL(blob)
      const origin = mergeResultOrigin(clips)
      const parentIds = clips.map(item => item.parentId || '')
      const sharedParent = parentIds.every(id => id === parentIds[0]) ? parentIds[0] : ''
      let at = origin
      if (sharedParent) {
        const parent = opts.nodes.value.find(item => item.id === sharedParent)
        const parentAt = parent ? absPosition(parent, opts.nodes.value) : { x: 0, y: 0 }
        at = { x: origin.x - parentAt.x, y: origin.y - parentAt.y }
      }
      const sample = clips[0]!
      const count = timeline?.length ?? clips.length
      const sibling = opts.spawnMediaNode(anchor, 'video', opts.t('canvas.merge.tag'), opts.t('canvas.merge.label', { n: count }), {
        at,
        w: sample.w,
        h: sample.h,
        parent: Boolean(sharedParent),
        select: !stillCurrent,
        link: false,
        data: {
          content: blobUrl,
          prompt: '',
          taskStatus: 'succeeded',
          taskProgress: 100,
          taskError: '',
          params: { videoEditOperation: 'concat' },
        },
      })
      for (const clip of clips) {
        opts.addEdges({
          id: `e-merge-${clip.id}-${sibling.id}`,
          source: clip.id,
          target: sibling.id,
          sourceHandle: 'out',
          targetHandle: 'in',
        })
      }
      opts.pushHistory()
      const nodeId = sibling.id
      blobUrl = ''
      opts.notify(opts.t('canvas.merge.ok', { n: count }))
      publishMergeProgress(null)
      const task = saveMergedAsset(nodeId, blob, count)
      trackMergeUpload(task)
      void task.catch(() => undefined)
    }
    catch (error) {
      if (blobUrl)
        URL.revokeObjectURL(blobUrl)
      opts.notify(failText(error), 'error')
    }
    finally {
      running.value = false
      window.setTimeout(() => {
        if (!running.value)
          publishMergeProgress(null)
      }, 700)
    }
  }

  async function saveMergedAsset(nodeId: string, blob: Blob, count: number) {
    try {
      const file = new File([blob], `merged-${count}.mp4`, { type: 'video/mp4' })
      const asset = await uploadAssetOnce(file, opts.canvasId?.())
      opts.updateNodeData(nodeId, { content: asset.url, assetId: asset.id })
      opts.pushHistory()
    }
    catch {
      opts.notify(opts.t('canvas.merge.uploadFail'), 'error')
      throw new Error('merge-upload')
    }
  }

  return { running, mergeClips }
}

async function uploadAssetOnce(file: File, canvasId?: number) {
  const uploaded = await assetApi.upload(file, { canvasId }, 'compose')
  if (uploaded?.success && uploaded.data?.url)
    return uploaded.data
  throw new Error(uploaded?.message || '')
}

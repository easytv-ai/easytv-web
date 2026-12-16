import { onScopeDispose, watch, type Ref } from 'vue'
import { absPosition, isContentNode, isNodeLocked, nodeSize, type CanvasFlowNode } from '~/utils/canvas-group'
import type { MergeVideoClip } from '~/utils/canvas-video-merge'
import { isMediaUrl } from '~/utils/media'

/** 以提交时的节点 ID 为准，状态轮询与任务内容回填的先后顺序不影响合成。 */
export function useCanvasViralAssembly(opts: {
  nodes: Ref<CanvasFlowNode[]>
  canvasId: () => number
  blocked: () => boolean
  running: Ref<boolean>
  merge: (clips: MergeVideoClip[], current: () => boolean) => Promise<void>
  finish: (id: string) => void
}) {
  let disposed = false
  let active = false
  onScopeDispose(() => { disposed = true })

  function ready() {
    if (opts.running.value || opts.blocked() || !opts.canvasId())
      return
    const list = opts.nodes.value
    for (const anchor of list) {
      if (!isContentNode(anchor))
        continue
      const job = anchor.data.viralAssembly
      if (!job || job.canvasId !== opts.canvasId() || job.ids[0] !== anchor.id || job.ids.length < 2)
        continue
      const clips: MergeVideoClip[] = []
      for (const id of job.ids) {
        const node = list.find(item => item.id === id)
        if (!isContentNode(node) || node.data.kind !== 'video' || isNodeLocked(node, list)
          || node.data.taskStatus !== 'succeeded' || !isMediaUrl(node.data.content))
          break
        clips.push({ id, url: node.data.content, ...absPosition(node, list), ...nodeSize(node), parentId: node.parentNode })
      }
      if (clips.length === job.ids.length)
        return { job, clips, anchor }
    }
  }

  watch(ready, async (value) => {
    if (!value || active)
      return
    const { job, clips, anchor } = value
    const current = () => !disposed && opts.canvasId() === job.canvasId && !opts.blocked()
      && anchor.data.viralAssembly === job && opts.nodes.value.includes(anchor)
      && clips.every(clip => {
        const node = opts.nodes.value.find(item => item.id === clip.id)
        return isContentNode(node) && node.data.content === clip.url && !isNodeLocked(node, opts.nodes.value)
      })
    active = true
    try {
      await opts.merge(clips, current)
    }
    finally {
      active = false
      // 拼接失败由合成器提示，保留原片段供手动重试，不自动循环重试。
      if (current())
        opts.finish(anchor.id)
    }
  }, { immediate: true, flush: 'post' })
}

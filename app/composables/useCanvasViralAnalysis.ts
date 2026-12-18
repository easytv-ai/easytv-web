import { onScopeDispose, watch, type Ref } from 'vue'
import taskApi from '~/api/task'
import mediaApi from '~/api/media'
import { isContentNode, type CanvasFlowNode } from '~/utils/canvas-group'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'
import { isMediaJobActive } from '~/utils/canvas-media-job'
import { startHiddenAwarePoll } from '~/utils/hidden-poll'
import { parseViralBreakdown } from '~/utils/canvas-viral'
import { applyRemakePictures, matchesRemakeSource } from '~/utils/remake-source'

type Job = NonNullable<CanvasNodeData['viralAnalysisJob']>
type Analysis = Job['analysis']

export function analysisPlan(analysis: Analysis, text: string, options: CanvasNodeData['remakeOptions']) {
  const parsed = parseViralBreakdown(text, analysis.duration)
  if (!parsed)
    return null
  return {
    ...analysis,
    ...(analysis.sourceKey ? { useSourceVideo: false } : {}),
    duration: analysis.duration || Math.max(...parsed.shots.map(shot => shot.end)),
    shots: parsed.shots,
    entities: applyRemakePictures(parsed.entities, options),
  }
}

async function readAnalysis(job: Job) {
  if (job.kind === 'media') {
    const res = await mediaApi.get(job.id)
    const data = res?.data
    if (!res?.success || !data || data.id !== job.id || isMediaJobActive(data.status))
      return
    return data.status === 2 ? { text: data.result_text } : { error: data.error }
  }
  const res = await taskApi.get(job.id)
  const data = res?.data
  if (!res?.success || !data || data.id !== job.id || data.status === 'pending' || data.status === 'running')
    return
  return data.status === 'succeeded' ? { text: data.result_text } : { error: data.error_msg }
}

/** 同一任务只轮询一次。刷新或撤销后只读已保存的任务号，永远不在恢复时发起分析。 */
export function useCanvasViralAnalysis(opts: {
  nodes: Ref<CanvasFlowNode[]>
  updateNodeData: (id: string, patch: Partial<CanvasNodeData>) => void
  pushHistory: () => void
  refreshWallet: () => unknown
  notify: (text: string, color: 'error') => void
  t: (key: string) => string
}) {
  const pollers = new Map<string, () => void>()
  const keyOf = (job: Job) => job.kind + ':' + job.id
  function start(job: Job) {
    const key = keyOf(job)
    let reading = false
    async function pull() {
      if (reading)
        return
      reading = true
      try {
        const result = await readAnalysis(job).catch(() => undefined)
        if (!result || pollers.get(key) !== stop)
          return
        stop()
        pollers.delete(key)
        let changed = false
        let error = ''
        for (const node of opts.nodes.value) {
          if (!isContentNode(node) || node.data.kind !== 'video')
            continue
          const current = node.data.viralAnalysisJob
          if (!current || keyOf(current) !== key)
            continue
          changed = true
          const patch: Partial<CanvasNodeData> = { viralAnalysisJob: undefined }
          if (matchesRemakeSource(node.data, current.analysis) && !node.data.viralPlan?.shots?.length) {
            // 每个版本有独立的分镜和素材，后续修改互不影响。
            const plan = analysisPlan(current.analysis, result.text || '', node.data.remakeOptions)
            if (plan) {
              patch.viralPlan = plan
              patch.remakeGroup = undefined
              const versions = node.data.remakeVersions
              if (versions && !Object.keys(versions.saved).length) {
                // 分镜编辑使用不可变更新，切换版本时只保存离开的版本。
                const saved: Record<number, typeof plan> = {}
                for (let i = 0; i < versions.count; i++) {
                  if (i !== versions.index)
                    saved[i] = plan
                }
                patch.remakeVersions = { ...versions, saved }
              }
            }
            else {
              error = 'error' in result ? result.error || opts.t('处理失败') : opts.t('拉片没有得到分镜，请重试')
            }
          }
          opts.updateNodeData(node.id, patch)
        }
        if (changed) {
          opts.pushHistory()
          void opts.refreshWallet()
          if (error)
            opts.notify(error, 'error')
        }
      }
      finally {
        reading = false
      }
    }
    const stop = startHiddenAwarePoll(pull, 3000)
    pollers.set(key, stop)
    void pull()
  }

  watch(() => opts.nodes.value.flatMap(node => isContentNode(node) && node.data.viralAnalysisJob ? [node.data.viralAnalysisJob] : []), (jobs) => {
    const active = new Set(jobs.map(keyOf))
    for (const [key, stop] of pollers) {
      if (!active.has(key)) {
        stop()
        pollers.delete(key)
      }
    }
    for (const job of jobs) {
      if (!pollers.has(keyOf(job)))
        start(job)
    }
  }, { immediate: true })

  onScopeDispose(() => {
    for (const stop of pollers.values())
      stop()
    pollers.clear()
  })
}

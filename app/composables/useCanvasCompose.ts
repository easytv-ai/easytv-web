import { onScopeDispose, ref, type Ref } from 'vue'
import assetApi from '~/api/asset'
import { useCanvasAssetSource } from '~/composables/useCanvasAssetSource'
import { composeApi } from '~/api/screenplay'
import type { ComposeJob } from '~/types/creative'
import { canvasMergeRunning, publishMergeProgress, trackMergeUpload } from '~/utils/canvas-merge-state'
import { canvasLocalUrl } from '~/utils/canvas-local-url'
import { MergeVideoError } from '~/utils/canvas-video-merge'
import {
  composeNodeSize,
  composeReady,
  type ComposeOptions,
  type ComposeSource,
} from '~/utils/canvas-compose'
import type { CanvasMediaSpawnLayout } from '~/composables/useCanvasMediaJobs'
import { isContentNode, type CanvasFlowNode } from '~/utils/canvas-group'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'
import { startHiddenAwarePoll } from '~/utils/hidden-poll'

type ComposeContentNode = CanvasFlowNode & { data: CanvasNodeData }

/** 与成片向导合成轮询同一节奏 */
export const COMPOSE_POLL_MS = 3000

export type ComposeRunState = {
  nodeId: string
  sourceIds: string[]
  job: ComposeJob | null
  error: string
  busy: boolean
}

export type ComposeSubmitHooks = {
  onNode?: (id: string) => void
  onDone?: (result: { ok: boolean, nodeId?: string, error?: string }) => void
}

/**
 * 画布合成在浏览器完成。只轮询旧画布上已有的合成任务。
 */
export function useCanvasCompose(opts: {
  addEdges: (edge: { id: string, source: string, target: string, sourceHandle: string, targetHandle: string }) => void
  canvasId: () => number
  nodes: Ref<CanvasFlowNode[]>
  findNode: (id: string) => CanvasFlowNode | undefined
  updateNodeData: (id: string, patch: Record<string, unknown>) => void
  spawnMediaNode: (
    from: ComposeContentNode,
    kind: 'image' | 'video' | 'audio',
    tag: string,
    label: string,
    layout?: CanvasMediaSpawnLayout,
  ) => ComposeContentNode
  pushHistory: () => void
  notify: (title: string, color?: 'neutral' | 'error') => void
  t: (key: string, params?: Record<string, unknown>) => string
  track: (event: string, props?: Record<string, unknown>) => void
  blocked?: () => boolean
}) {
  const canvasSource = useCanvasAssetSource(opts.canvasId)
  const run = ref<ComposeRunState | null>(null)
  let stopPoll = () => {}
  let submitHooks: ComposeSubmitHooks | undefined

  function settleSubmit(result: { ok: boolean, nodeId?: string, error?: string }) {
    const hooks = submitHooks
    submitHooks = undefined
    hooks?.onDone?.(result)
  }

  function patchRun(patch: Partial<ComposeRunState>) {
    if (run.value)
      run.value = { ...run.value, ...patch }
  }

  function applyJob(nodeId: string, job: ComposeJob) {
    const progress = Math.min(100, Math.max(0, Number(job.progress) || 0))
    if (job.status === 2) {
      opts.updateNodeData(nodeId, {
        content: job.output_url || '',
        assetId: job.output_asset_id || undefined,
        composeJobId: job.id,
        taskStatus: 'succeeded',
        taskProgress: 100,
        taskError: '',
      })
      return
    }
    if (job.status === -1) {
      opts.updateNodeData(nodeId, {
        composeJobId: job.id,
        taskStatus: 'failed',
        taskProgress: progress,
        taskError: job.error || '',
      })
      return
    }
    opts.updateNodeData(nodeId, {
      composeJobId: job.id,
      taskStatus: 'running',
      taskProgress: progress,
      taskError: '',
    })
  }

  function stopComposePoll() {
    stopPoll()
    stopPoll = () => {}
  }

  async function pollOnce() {
    const current = run.value
    const jobId = current?.job?.id
    if (!current || !jobId)
      return
    const res = await composeApi.get(jobId)
    if (run.value?.job?.id !== jobId || !res?.success || !res.data)
      return
    applyJob(current.nodeId, res.data)
    patchRun({ job: res.data })
    if (res.data.status === 2) {
      stopComposePoll()
      patchRun({ busy: false, error: '' })
      opts.pushHistory()
      opts.track('canvas_compose_ok', {
        canvas_id: opts.canvasId(),
        compose_id: res.data.id,
        clips: current.sourceIds.length,
        duration: res.data.duration,
        preview: Boolean(res.data.preview),
      })
      opts.notify(res.data.warning
        ? opts.t('canvas.compose.warn', { warning: res.data.warning })
        : opts.t('canvas.compose.ok'))
      settleSubmit({ ok: true, nodeId: current.nodeId })
      return
    }
    if (res.data.status === -1) {
      stopComposePoll()
      const message = res.data.error || opts.t('canvas.compose.failed')
      patchRun({ busy: false, error: message })
      opts.notify(message, 'error')
      settleSubmit({ ok: false, nodeId: current.nodeId, error: message })
    }
  }

  function watchJob() {
    stopComposePoll()
    const job = run.value?.job
    if (!job || (job.status !== 0 && job.status !== 1))
      return
    stopPoll = startHiddenAwarePoll(() => { void pollOnce() }, COMPOSE_POLL_MS)
  }

  async function submit(ordered: ComposeSource[], options: ComposeOptions, hooks?: ComposeSubmitHooks) {
    if (opts.blocked?.() || run.value?.busy) {
      hooks?.onDone?.({ ok: false, error: 'busy' })
      return
    }
    if (!composeReady(ordered.map(item => ({ kind: 'video', assetId: item.assetId })))) {
      opts.notify(opts.t('canvas.compose.needTwo'), 'error')
      hooks?.onDone?.({ ok: false, error: 'needTwo' })
      return
    }
    const first = opts.findNode(ordered[0]!.id)
    if (!first || !isContentNode(first)) {
      opts.notify(opts.t('canvas.compose.needClip'), 'error')
      hooks?.onDone?.({ ok: false, error: 'needClip' })
      return
    }

    if (canvasMergeRunning.value) {
      opts.notify(opts.t('canvas.cut.busy'), 'error')
      hooks?.onDone?.({ ok: false, error: 'busy' })
      return
    }
    submitHooks = hooks
    run.value = {
      nodeId: '',
      sourceIds: ordered.map(item => item.id),
      job: { id: 0, status: 1, progress: 0 } as ComposeJob,
      error: '',
      busy: true,
    }
    canvasMergeRunning.value = true
    publishMergeProgress({ phase: 'loading', progress: 0 })
    let scoreUrl = ''
    try {
      const canvas = await canvasSource.ensure()
      if (!canvas) throw new Error(opts.t('保存失败'))
      const score = options.autoScore ? (await import('~/utils/canvas-agent-score')).renderCutScore(ordered) : null
      if (options.autoScore && !score)
        throw new Error(opts.t('canvas.chat.production.scoreLimit'))
      const audio = options.bgmAssetId && opts.nodes.value.find(node =>
        isContentNode(node) && node.data.kind === 'audio' && node.data.assetId === options.bgmAssetId)
      if (score)
        scoreUrl = URL.createObjectURL(score)
      const bgm = scoreUrl || (audio && isContentNode(audio) ? audio.data.content : '')
      if (options.bgmAssetId && !bgm)
        throw new Error(opts.t('canvas.compose.needClip'))
      const text = options.subtitleNodeId ? opts.findNode(options.subtitleNodeId) : null
      const { composeInBrowser } = await import('~/utils/canvas-compose-browser')
      const blob = await composeInBrowser(ordered, options, bgm, isContentNode(text) ? text.data.content : '', (p) => {
        publishMergeProgress(p)
        if (run.value?.job)
          run.value.job.progress = Math.max(run.value.job.progress, p.progress)
      })
      if (opts.canvasId() !== canvas || opts.blocked?.() || ordered.some(item => !opts.findNode(item.id)))
        throw new Error(opts.t('canvas.job.interrupted'))
      const localUrl = canvasLocalUrl(blob)
      const right = Math.max(...ordered.map(item => item.x + item.w))
      const top = Math.min(...ordered.map(item => item.y))
      const sibling = opts.spawnMediaNode(first, 'video', opts.t('canvas.compose.tag'), opts.t('canvas.compose.label', { n: ordered.length }), {
        at: { x: right + 80, y: top },
        ...composeNodeSize(options.aspect),
        data: {
          content: localUrl, prompt: '', taskStatus: 'succeeded', taskProgress: 100,
          params: { videoEditOperation: 'concat' },
        },
        select: true, link: false, parent: false,
      })
      for (const source of new Set(ordered.map(item => item.id))) {
        opts.addEdges({
          id: 'e-compose-' + source + '-' + sibling.id, source, target: sibling.id, sourceHandle: 'out', targetHandle: 'in',
        })
      }
      hooks?.onNode?.(sibling.id)
      patchRun({ nodeId: sibling.id, busy: false, error: '', job: { id: 0, status: 2, progress: 100 } as ComposeJob })
      const save = async () => {
        const file = new File([blob], 'compose-' + ordered.length + '.mp4', { type: 'video/mp4' })
        const uploaded = await assetApi.upload(file, { canvasId: canvas }, 'compose')
        if (!uploaded?.success || !uploaded.data?.url)
          throw new Error('compose-upload')
        const node = opts.findNode(sibling.id)
        if (opts.canvasId() === canvas && isContentNode(node) && node.data.content === localUrl) {
          opts.updateNodeData(sibling.id, { content: uploaded.data.url, assetId: uploaded.data.id })
          opts.pushHistory()
        }
      }
      const upload = save()
      trackMergeUpload(upload)
      void upload.catch(() => opts.notify(opts.t('canvas.merge.uploadFail'), 'error'))
      opts.pushHistory()
      opts.track('canvas_compose_ok', { canvas_id: canvas, clips: ordered.length, browser: true })
      opts.notify(opts.t('canvas.compose.ok'))
      settleSubmit({ ok: true, nodeId: sibling.id })
    }
    catch (error) {
      const message = error instanceof MergeVideoError
        ? opts.t('canvas.merge.fail')
        : (error instanceof Error && error.message ? error.message : opts.t('canvas.compose.submitFail'))
      patchRun({ busy: false, error: message, nodeId: '', job: { id: 0, status: -1, progress: 0, error: message } as ComposeJob })
      opts.notify(message, 'error')
      settleSubmit({ ok: false, error: message })
    }
    finally {
      canvasMergeRunning.value = false
      publishMergeProgress(null)
      if (scoreUrl)
        URL.revokeObjectURL(scoreUrl)
    }
  }

  function resume() {
    if (run.value?.busy)
      return
    for (const node of opts.nodes.value) {
      if (!isContentNode(node))
        continue
      const jobId = Number(node.data.composeJobId) || 0
      if (jobId <= 0)
        continue
      const status = node.data.taskStatus
      if (node.data.content && status === 'succeeded')
        continue
      if (status !== 'pending' && status !== 'running')
        continue
      run.value = {
        nodeId: node.id,
        sourceIds: [],
        job: { id: jobId, status: 1, progress: Number(node.data.taskProgress) || 0 } as ComposeJob,
        error: '',
        busy: status === 'pending' || status === 'running',
      }
      if (status === 'pending' || status === 'running')
        watchJob()
      return
    }
  }

  onScopeDispose(() => stopComposePoll())

  return { run, submit, resume }
}

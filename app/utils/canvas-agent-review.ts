import type { Asset, GenerationTask } from '~/types/creative'
import { captureVideoFrame, probeMediaDuration } from './canvas-video-frame'
import { glanceVideo } from './canvas-video-glance'
import { resolveMediaUrl } from './media'
import { parseReview, reviewPrompt, type AgentDirection, type ProductionStep, type Review } from './canvas-agent-run'
import type rawAssetApi from '~/api/asset'
import type rawTaskApi from '~/api/task'

type ReviewOptions = {
  tasks: Pick<typeof rawTaskApi, 'create' | 'get'>
  assets: Pick<typeof rawAssetApi, 'get' | 'upload'>
  model: string
  direction?: AgentDirection
  goal: string
  referenceId?: number
  locale: string
  signal: AbortSignal
  started: () => void
}

function waitTick(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    function done() {
      signal.removeEventListener('abort', done)
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(done, 2000)
    signal.addEventListener('abort', done, { once: true })
  })
}

/** 使用真实产物，不将聊天缩略图或上一次成功结果当成本次输出。 */
export async function reviewProductionTask(task: GenerationTask, step: ProductionStep, opts: ReviewOptions): Promise<Review | null> {
  const { tasks, assets, signal } = opts
  if (signal.aborted || task.status !== 'succeeded' || !task.result_asset_id || !['image', 'video'].includes(task.type))
    return null
  const res = await assets.get(task.result_asset_id)
  const asset: Asset | undefined = res?.success ? res.data : undefined
  if (signal.aborted || !asset || asset.id !== task.result_asset_id || asset.type !== task.type || (asset.task_id && asset.task_id !== task.id))
    return null
  const outputs = [asset.id]
  if (asset.type === 'video') {
    const src = resolveMediaUrl(asset.url)
    const sample = await glanceVideo({
      src, maxFrames: 3,
      durationOf: async () => asset.duration || await probeMediaDuration(src),
      capture: (url, time) => signal.aborted ? Promise.reject(new Error()) : captureVideoFrame(url, time),
      upload: async (file) => {
        if (signal.aborted)
          return 0
        const saved = await assets.upload(file, undefined, 'media')
        return saved?.success ? saved.data?.id || 0 : 0
      },
    })
    if (!sample?.imageIds.length)
      return null
    outputs.splice(0, 1, ...sample.imageIds)
  }
  if (signal.aborted)
    return null
  const references = (task.inputs || []).filter(input => input.asset_id > 0 && ['image', 'reference', 'reference_image', 'first_frame', 'last_frame', 'character', 'style', 'scene'].includes(input.role || ''))
  const anchor = opts.referenceId && !outputs.includes(opts.referenceId) ? [opts.referenceId] : []
  const ids = [...new Set([...outputs, ...anchor, ...references.map(input => input.asset_id)])].slice(0, 4)
  const created = await tasks.create({
    canvas_id: task.canvas_id, type: 'text', model: opts.model,
    prompt: reviewPrompt(task, opts.direction, opts.goal, outputs.length, opts.locale, anchor.length > 0),
    inputs: ids.map(asset_id => ({ asset_id, role: 'image' })),
  })
  if (!created?.success || !created.data)
    throw new Error(created?.message || '')
  let audit = created.data
  step.reviewTaskId = audit.id
  opts.started()
  const deadline = Date.now() + 5 * 60_000
  while (!signal.aborted && (audit.status === 'pending' || audit.status === 'running')) {
    await waitTick(signal)
    if (signal.aborted || Date.now() > deadline)
      return null
    const poll = await tasks.get(audit.id)
    if (poll?.success && poll.data?.id === audit.id)
      audit = poll.data
  }
  if (signal.aborted || audit.status !== 'succeeded' || audit.canvas_id !== task.canvas_id || audit.type !== 'text')
    return null
  return parseReview(audit.result_text, task.prompt)
}

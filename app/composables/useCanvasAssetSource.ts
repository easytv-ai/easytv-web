import { hasInjectionContext, inject, type InjectionKey } from 'vue'
import assetApi from '~/api/asset'
import taskApi from '~/api/task'
import { batchApi } from '~/api/batch'
import mediaApi from '~/api/media'
import type { ApiResponse, GenerationBatch, GenerationModel, GenerationTask } from '~/types/creative'

/** 未保存的画布也必须先取得真实 ID；并发生成和多文件上传共用首次保存。 */
export function firstCanvasSave(current: () => number, save: () => Promise<void>, valid: () => boolean) {
  let pending: Promise<number> | undefined
  return () => {
    if (!valid()) return Promise.resolve(0)
    if (current()) return Promise.resolve(current())
    pending ??= save().then(() => valid() ? current() : 0, () => 0).finally(() => { pending = undefined })
    return pending
  }
}

export type CanvasAssetSession = {
  ensure: () => Promise<number>
  hold: (ids: number[]) => Promise<boolean>
  imported: (ids: number[]) => void
  current?: (id: number) => boolean
}
export const canvasAssetSessionKey: InjectionKey<CanvasAssetSession> = Symbol('canvasAssetSession')

type CanvasTask = Parameters<typeof taskApi.create>[0]

// 单次提交、同一批次的多版视频都按各自的输出尺寸适配首帧。只替换请求里的引用。
export async function prepareCanvasFrames<T extends CanvasTask>(
  items: T[], models: Pick<GenerationModel, 'model' | 'frame_match'>[], canvasId: number | undefined, valid: () => boolean,
): Promise<ApiResponse<T[]>> {
  const prepared: T[] = []
  const fitted = new Map<string, number>()
  for (const item of items) {
    if (item.type !== 'video' || !item.inputs?.some(input => input.role === 'first_frame' || input.role === 'image')
      || !models.some(model => model.model === item.model && model.frame_match === 1)) {
      prepared.push(item)
      continue
    }
    const inputs = item.inputs.map(input => ({ ...input }))
    try {
      const { frameTarget } = await import('~/utils/canvas-image-edit')
      const { browserFrameAsset } = await import('~/utils/browser-frame')
      const target = frameTarget(item.params)
      if (target) {
        for (const input of inputs) {
          if (input.role !== 'first_frame' && input.role !== 'image') continue
          const key = `${input.asset_id}:${target.width}x${target.height}`
          const existing = fitted.get(key)
          if (existing) {
            input.asset_id = existing
            continue
          }
          input.asset_id = await browserFrameAsset(input.asset_id, target, canvasId, valid)
          if (!input.asset_id) return { success: false }
          fitted.set(key, input.asset_id)
        }
      }
    }
    catch {
      return { success: false, message: '首帧尺寸适配失败' }
    }
    prepared.push({ ...item, inputs })
  }
  return valid() ? { success: true, data: prepared } : { success: false }
}

/** 同一个选择器也用于资产库、风格和附件。只有画布内的请求才触发首存。 */
export function useCanvasAssetSource(current?: () => number | undefined) {
  const models = import.meta.client ? useState<GenerationModel[]>('generation-models', () => []) : null
  const session = hasInjectionContext() ? inject(canvasAssetSessionKey, null) : null
  const target = hasInjectionContext() ? inject('assetUploadCanvasId', () => 0) : () => 0
  const ensure = () => session ? session.ensure() : Promise.resolve(current?.() || target() || 0)
  function run<T>(send: (id: number | undefined) => Promise<ApiResponse<T>>): Promise<ApiResponse<T>> {
    if (!session) return send(current?.() || target() || undefined)
    return session.ensure().then(async (id) => {
      if (!id || session.current?.(id) === false) return { success: false }
      const result = await send(id)
      return session.current?.(id) === false ? { success: false } : result
    })
  }
  async function task(body: CanvasTask) {
    return run<GenerationTask>(async (id) => {
      const canvas_id = id ?? body.canvas_id
      const result = await prepareCanvasFrames([body], models?.value || [], canvas_id, () => !canvas_id || session?.current?.(canvas_id) !== false)
      if (!result.data) return { success: false, message: result.message }
      return taskApi.create({ ...result.data[0]!, canvas_id })
    })
  }
  async function batch(id: number, body: Parameters<typeof batchApi.create>[1]): Promise<ApiResponse<GenerationBatch>> {
    const valid = () => (!current || current() === id) && session?.current?.(id) !== false
    const result = await prepareCanvasFrames(body.items, models?.value || [], id, valid)
    if (!result.data) return { success: false, message: result.message }
    return batchApi.create(id, { ...body, items: result.data })
  }
  return {
    run,
    ensure,
    hasSession: !!session,
    current: (id: number) => session?.current?.(id) !== false,
    hold: (ids: number[]) => session ? session.hold(ids) : Promise.resolve(true),
    imported: (ids: number[]) => session?.imported(ids),
    upload: (file: File) => run(canvasId => assetApi.upload(file, { canvasId })),
    task,
    batch,
    media: (body: Parameters<typeof mediaApi.create>[0]) => run(id => mediaApi.create({ ...body, canvas_id: id ?? body.canvas_id })),
  }
}

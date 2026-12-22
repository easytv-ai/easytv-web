import { hasInjectionContext, inject, type InjectionKey } from 'vue'
import assetApi from '~/api/asset'
import taskApi from '~/api/task'
import mediaApi from '~/api/media'
import type { ApiResponse } from '~/types/creative'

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

/** 同一个选择器也用于资产库、风格和附件。只有画布内的请求才触发首存。 */
export function useCanvasAssetSource(current?: () => number | undefined) {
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
  return {
    run,
    ensure,
    hasSession: !!session,
    current: (id: number) => session?.current?.(id) !== false,
    hold: (ids: number[]) => session ? session.hold(ids) : Promise.resolve(true),
    imported: (ids: number[]) => session?.imported(ids),
    upload: (file: File) => run(canvasId => assetApi.upload(file, { canvasId })),
    task: (body: Parameters<typeof taskApi.create>[0]) => run(id => taskApi.create({ ...body, canvas_id: id ?? body.canvas_id })),
    media: (body: Parameters<typeof mediaApi.create>[0]) => run(id => mediaApi.create({ ...body, canvas_id: id ?? body.canvas_id })),
  }
}

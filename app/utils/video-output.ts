import type { GenerationModel } from '~/types/creative'
import { effectiveUnitPrice, estimateTaskPoints, priceFactorOf } from './model-price'

type VideoModel = Pick<GenerationModel, 'resolutions' | 'durations' | 'default_resolution'>

/** 自动选档的入口用同一份结果报价、生成节点和提交。保留支持的偏好，否则用模型默认档。 */
export function videoOutput(model: VideoModel | undefined, seconds: number, preferred = '') {
  const list = model?.resolutions || []
  const match = (value?: string) => list.find(r => r.toLowerCase() === value?.trim().toLowerCase())
  const resolution = list.length
    ? match(preferred) || match(model?.default_resolution) || match('720P') || list[0]!
    : preferred || model?.default_resolution || '720P'
  const options = [...(model?.durations || [])].sort((a, b) => a - b)
  const wanted = Math.max(1, Math.round(seconds) || 5)
  const duration = options.find(n => n >= wanted) ?? options.at(-1) ?? wanted
  return { resolution, duration }
}

export const PLAN_IMAGE_PARAMS = { clarity: '2K', quality: 'std' } as const

/** 向导以分镜图为首帧，未配置时长时和分层生成用同一组默认值。 */
export const PLAN_VIDEO_DURATIONS = [5, 10, 15]
export function planVideoOutput(model: VideoModel | undefined, seconds: number) {
  return videoOutput({ ...model, durations: model?.durations?.length ? model.durations : PLAN_VIDEO_DURATIONS }, seconds, '720P')
}

export function frameVideoPoints(model: GenerationModel, member: boolean, output: ReturnType<typeof videoOutput>, audio: boolean) {
  const factor = priceFactorOf(model.price_factors, output.resolution, false, output.duration, 0, model.model, true, audio)
  return estimateTaskPoints(effectiveUnitPrice(model, member), model.unit, 1, output.duration, factor)
}

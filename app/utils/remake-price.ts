import type { GenerationModel, GenerationModelDetail } from '~/types/creative'
import { videoReferenceLimits } from './canvas-reference-support'
import { hasNativeAudio } from './canvas-talking'
import { viralParamOptions, viralSegmentLimit, viralSegments, viralSegmentTiming } from './canvas-viral'
import { effectiveUnitPrice, estimateSecondDuration, estimateTaskPoints, priceFactorOf } from './model-price'

/** 拉片前还没有镜头边界，先将全片按模型限制分段。每版独立拉片，每段独立计价取整。 */
export function estimateRemakePoints(input: {
  duration: number
  versions: number
  video?: GenerationModel
  vision?: GenerationModel
  detail: GenerationModelDetail | null
  resolution: string
  hasPictures: boolean
  isMember: boolean
}) {
  const { duration, versions, video, vision, detail, resolution, hasPictures, isMember } = input
  if (!video?.priced || !vision?.priced || !(duration > 0))
    return null

  const { durations, audio } = viralParamOptions(detail, video)
  const limits = videoReferenceLimits(detail)
  // 与画布默认值一致，指定替换图后默认只参考图片。
  const useSource = !hasPictures
  const limit = viralSegmentLimit(durations, limits, useSource)
  const shots = viralSegments([{ start: 0, end: duration, text: '' }], limit)
  if (!shots.length)
    return null

  const price = effectiveUnitPrice(video, isMember)
  const hasAudio = (audio || !detail?.params) && hasNativeAudio(video)
  let generation = 0
  for (const shot of shots) {
    const { seconds, window } = viralSegmentTiming(duration, shot, durations, limits, useSource)
    if (useSource && !window)
      return null
    const referenceSeconds = window ? window.end - window.start : 0
    const factor = priceFactorOf(video.price_factors, resolution, useSource, seconds, referenceSeconds, video.model, hasPictures, hasAudio)
    generation += estimateTaskPoints(price, video.unit, 1, seconds, factor)
  }
  const analysis = estimateTaskPoints(effectiveUnitPrice(vision, isMember), vision.unit, 1, estimateSecondDuration(0))
  return { analysis, generation, total: (analysis + generation) * versions }
}

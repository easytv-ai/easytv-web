import type { GenerationModel, GenerationModelDetail } from '~/types/creative'
import { videoReferenceLimits } from './canvas-reference-support'
import { hasNativeAudio } from './canvas-talking'
import { viralParamOptions, viralSegmentLimit, viralSegments, viralSegmentTiming } from './canvas-viral'
import { effectiveUnitPrice, estimateSecondDuration, estimateTaskPoints, priceFactorOf } from './model-price'

export function remakeAnalysisPoints(vision: GenerationModel | undefined, isMember: boolean) {
  if (!vision?.priced)
    return null
  return Math.ceil(estimateTaskPoints(effectiveUnitPrice(vision, isMember), vision.unit, 1, estimateSecondDuration(0)))
}

/** 原片只分析一次。生成按每版、每段独立计价取整。 */
export function estimateRemakePoints(input: {
  duration: number
  versions: number
  video?: GenerationModel
  vision?: GenerationModel
  detail: GenerationModelDetail | null
  resolution: string
  pictureCount: number
  localVideo?: boolean
  isMember: boolean
}) {
  const { duration, versions, video, vision, detail, resolution, pictureCount, isMember } = input
  const analysis = remakeAnalysisPoints(vision, isMember)
  if (!video?.priced || analysis === null || !(duration > 0))
    return null

  const { durations, audio } = viralParamOptions(detail, video)
  const limits = videoReferenceLimits(detail)
  // 本地原片默认创意复刻，已有云端素材沿用原片参考。
  const useSource = !input.localVideo && !pictureCount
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
    const factor = priceFactorOf(video.price_factors, resolution, useSource, seconds, referenceSeconds, video.model, pictureCount, hasAudio)
    generation += estimateTaskPoints(price, video.unit, 1, seconds, factor)
  }
  return { analysis, generation, total: analysis + generation * versions }
}

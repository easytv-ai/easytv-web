import { describe, expect, it } from 'vitest'
import type { GenerationModel } from '~/types/creative'
import { canvasVideoSpec } from './canvas-video-spec'
import { viralParamOptions } from './canvas-viral'
import { frameVideoPoints, PLAN_IMAGE_PARAMS, planVideoOutput, videoOutput } from './video-output'
import { estimateImagePoints } from './model-price'

describe('自动选档与报价', () => {
  it('时长取后台有效档，智能时长和清晰度仍可选', () => {
    const detail = {
      durations: [2, 3, 24],
      resolutions: ['1080P', '720P'],
      default_resolution: '720P',
      params: { video: { properties: {
        duration: { enum: [-1, 2, 3, 24, 25, 30] },
        resolution: { enum: ['1080p', '720p'], default: '1080p' },
      } } },
    }
    for (const spec of [canvasVideoSpec(detail), viralParamOptions(detail)]) {
      expect(spec.durations).toEqual([2, 3, 24])
      expect(spec.resolutionDefault).toBe('720p')
    }
    expect(canvasVideoSpec(detail).smartDuration).toBe(true)
    expect(videoOutput(detail, 25, '2K')).toEqual({ resolution: '720P', duration: 24 })
  })

  it('向导和导演台使用支持的分辨率，向上匹配时长，首帧参与报价', () => {
    const model: GenerationModel = {
      provider: 'easyapi', model: 'test', type: 'video', label: 'Test', priced: true,
      unit: 'second', points_per_unit: 12, member_points_per_unit: 0,
      resolutions: ['480P', '720P'], durations: [4, 5, 6, 7], default_resolution: '720P',
      price_factors: { resolution: { '480P': 0.444792, '720P': 1 }, reference_image_add_seconds: 0.041667 },
    }
    const plan = planVideoOutput(model, 3)
    expect(plan).toEqual({ resolution: '720P', duration: 4 })
    expect(videoOutput(model, 3, '1080P')).toEqual(plan)
    expect(frameVideoPoints(model, false, plan, true)).toBe(49)
    expect(planVideoOutput(undefined, 6).duration).toBe(10)
    expect(planVideoOutput({ resolutions: ['480P', '768P'] }, 5).resolution).toBe('480P')
  })

  it('向导生图使用实际 2K 尺寸并累计参考图', () => {
    const model = {
      model: 'qwen-image-3.0-pro', points_per_unit: 6, member_points_per_unit: 0,
      price_factors: { image_output_tier: { '1K': 1, '2K': 2.000027 }, image_input_ratio: 0.080014 },
    }
    expect(estimateImagePoints(model, false, PLAN_IMAGE_PARAMS)).toBe(13)
    expect(estimateImagePoints(model, false, PLAN_IMAGE_PARAMS, 4)).toBe(14)
  })
})

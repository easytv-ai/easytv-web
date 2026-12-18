import { describe, expect, it } from 'vitest'
import type { GenerationModel } from '~/types/creative'
import { estimateRemakePoints } from './remake-price'

const video: GenerationModel = {
  type: 'video', provider: 'test', model: 'wan3.0-video', label: 'Video', priced: true,
  unit: 'second', points_per_unit: 3, member_points_per_unit: 2, durations: [5, 10],
  price_factors: { resolution: { '1080P': 2 } },
}
const vision: GenerationModel = {
  ...video, type: 'text', model: 'vision', unit: 'call', points_per_unit: 4,
}
const input = {
  video, vision, duration: 6, versions: 1, resolution: '720P',
  detail: null, hasPictures: false, isMember: false,
}

describe('首页复刻预估积分', () => {
  it('按输出档位加原片秒数计费，多版共用一次分析', () => {
    expect(estimateRemakePoints(input)).toEqual({ analysis: 4, generation: 33, total: 37 })
    expect(estimateRemakePoints({ ...input, versions: 3, resolution: '1080P' }))
      .toEqual({ analysis: 4, generation: 66, total: 202 })
  })

  it('本地原片默认不计视频参考费用，多版本只计一次分析', () => {
    const creative = estimateRemakePoints({ ...input, localVideo: true, versions: 3 })!
    expect(creative.total).toBe(4 + creative.generation * 3)
    expect(creative.generation).toBeLessThan(estimateRemakePoints(input)!.generation)
  })

  it('会员和促销使用生效单价，指定图片后按参考图倍率计费', () => {
    const promo = { ...video, effective_member_points_per_unit: 1, price_factors: { reference_image_ratio: 1.5 } }
    expect(estimateRemakePoints({ ...input, video: promo, hasPictures: true, isMember: true }))
      .toEqual({ analysis: 2, generation: 8, total: 10 })
  })

  it('长视频按模型档位分段，每段单独取整，拉片只算一次', () => {
    const perCall: GenerationModel = { ...video, model: 'per-call', unit: 'call', price_factors: { video_input_ratio: 1.5 } }
    expect(estimateRemakePoints({ ...input, video: perCall, duration: 21 }))
      .toEqual({ analysis: 4, generation: 15, total: 19 })
  })

  it('未读到时长或缺少定价时不报零积分', () => {
    expect(estimateRemakePoints({ ...input, duration: 0 })).toBeNull()
    expect(estimateRemakePoints({ ...input, video: undefined })).toBeNull()
    expect(estimateRemakePoints({ ...input, vision: { ...vision, priced: false } })).toBeNull()
  })
})

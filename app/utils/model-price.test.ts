import { describe, expect, it } from 'vitest'
import { estimateTaskPoints, estimateUpscalePoints, priceFactorOf } from './model-price'

describe('estimateUpscalePoints', () => {
  it('按原图像素和倍数计价，和 billing.go 同一组数', () => {
    expect(estimateUpscalePoints(8, 1024, 1024, 2)).toBe(9)
    expect(estimateUpscalePoints(8, 1024, 1024, 4)).toBe(34)
    expect(estimateUpscalePoints(8, 1024, 1024, 6)).toBe(76)
    expect(estimateUpscalePoints(8, 2048, 2048, 2)).toBe(34)
    expect(estimateUpscalePoints(6, 1024, 1024, 2)).toBe(7)
  })

  it('没有原图尺寸时按倍数面积比，2、4、6 各不相同', () => {
    expect(estimateUpscalePoints(8, 0, 0, 2)).toBe(8)
    expect(estimateUpscalePoints(8, 0, 0, 4)).toBe(32)
    expect(estimateUpscalePoints(8, 0, 0, 6)).toBe(72)
  })

  it('原图小于基准时不低于模型单价乘倍数面积比', () => {
    expect(estimateUpscalePoints(5, 100, 100, 2)).toBe(5)
    expect(estimateUpscalePoints(5, 100, 100, 4)).toBe(20)
    expect(estimateUpscalePoints(5, 100, 100, 6)).toBe(45)
  })

  it('非法倍数按 2 倍，普通生图不走这条', () => {
    expect(estimateUpscalePoints(8, 1024, 1024, 3)).toBe(9)
    expect(estimateUpscalePoints(0, 1024, 1024, 4)).toBe(0)
    expect(estimateTaskPoints(8, 'image', 1)).toBe(8)
  })
})

describe('price factors', () => {
  const factors = {
    resolution: { '720P': 1, '1080P': 1.5 },
    video_input_ratio: 1.2,
  }

  it('分辨率和参考视频改变积分，基准档保持原价', () => {
    expect(priceFactorOf(factors, '720p', false)).toBe(1)
    expect(priceFactorOf(factors, '1080P', false)).toBe(1.5)
    expect(estimateTaskPoints(10, 'second', 1, 4, priceFactorOf(factors, '1080P', false))).toBe(60)
    expect(estimateTaskPoints(10, 'second', 1, 4, priceFactorOf(factors, '1080P', true))).toBe(72)
    expect(estimateTaskPoints(38, 'second', 1, 1, 1.108393)).toBe(43)
    const timed = { resolution: { '720P': 1 }, video_input: { '720P': 0.608696 }, video_input_add_seconds: 5 }
    expect(priceFactorOf(timed, '720P', true, 5)).toBeCloseTo(1.217392, 6)
  })

  it('万相参考视频按输入秒数加进计费时长', () => {
    const wan = { resolution: { '480P': 0.5, '720P': 1, '1080P': 2 }, video_input_bill_seconds: true }
    expect(priceFactorOf(wan, '480P', false, 3, 5)).toBe(0.5)
    expect(priceFactorOf(wan, '480P', true, 3, 5)).toBeCloseTo(0.5 * 8 / 3, 6)
    expect(estimateTaskPoints(16, 'second', 1, 3, priceFactorOf(wan, '480P', true, 3, 5))).toBe(64)
    expect(priceFactorOf({ resolution: { '480P': 0.5, '720P': 1 } }, '480P', true, 3, 5, 'wan3.0-video')).toBeCloseTo(0.5 * 8 / 3, 6)
    expect(priceFactorOf(wan, '480P', true, 3, 0)).toBe(0.5)
  })
})

import { describe, expect, it } from 'vitest'
import { tokenRateLabel, modelFreeCovers, freeRemaining, audioTaskSeconds, countInputImages, estimateAudioPoints, isGenerationModel, estimateImagePoints, estimateAudioSeconds, estimateTaskPoints, estimateUpscalePoints, imageBillSize, imageChargeFactor, normalizePriceImageTier, paramBool, priceFactorOf, smartDurationSeconds, videoBillResolution, withStyleRefs } from './model-price'

describe('tokenRateLabel', () => {
  it('区分分档、零价、未提供的费率和高峰时间', () => {
    const item = { token_pricing: {
      tiers: [{ when: 'len <= 32000', rates: { p: 10, c: 40, cr: 0.2, cc: 0 } }, { rates: { p: 20, c: 80, cr: 1, cc: 0 } }],
      peak_hours: '09:00–12:00', peak: 1.5, workday: true,
    } }
    const t = (k: string) => k
    const short = tokenRateLabel(item, t)
    expect(short).toContain('tokenBilling.p 10')
    expect(short).not.toContain('tokenBilling.c 80')
    const full = tokenRateLabel(item, t, true)
    for (const s of ['len <= 32000', 'tokenBilling.cr 0.2', 'tokenBilling.cc 0', 'tokenBilling.c 80', '09:00–12:00 ×1.5'])
      expect(full).toContain(s)
    expect(full).not.toContain('tokenBilling.ao')
  })
})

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
  it('视频中的按张附加费不随分辨率放大，互斥的图和视频倍率不叠加', () => {
    const fixed = { resolution: { '480P': 1, '768P': 10 / 7 }, image_input_ratio: 10 / 7 }
    expect(estimateTaskPoints(7, 'second', 1, 5, priceFactorOf(fixed, '768P', false, 5, 0, '', 2))).toBe(70)
    expect(estimateTaskPoints(7, 'second', 1, 5, priceFactorOf(fixed, '480P', false, 5, 0, '', 1))).toBe(45)
    const exclusive = { video_input_ratio: 0.6, reference_image_add_seconds: 1 / 24, reference_image_without_video: true }
    expect(priceFactorOf(exclusive, '', true, 5, 3, '', 1)).toBe(0.6)
    expect(priceFactorOf(exclusive, '', false, 5, 0, '', 1)).toBeCloseTo(1 + 1 / 120)
  })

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
    expect(priceFactorOf(wan, '720P', true, 3, 0.3)).toBeCloseTo(4 / 3, 6)
  })
})

it('按实际提交的画质和尺寸逐张计费', () => {
  const gpt = { model: 'gpt-image-2', points_per_unit: 8, member_points_per_unit: 0, price_factors: { image_quality: { medium: 0.909876563, high: 3.613842187 }, image_input_ratio: 0.14016 } }
  expect(estimateImagePoints(gpt, false, { clarity: '2K', quality: 'std' })).toBe(8)
  expect(estimateImagePoints(gpt, false, { clarity: '2K' }, 1)).toBe(31)
  expect(estimateImagePoints({ ...gpt, image_input: 'none' }, false, {}, 3)).toBe(8)
  const gemini = { ...gpt, model: 'gemini-3.1-flash-image', points_per_unit: 13, price_factors: { image_output_tier: { '4K': 2.186698294 } } }
  expect(estimateImagePoints(gemini, false, { clarity: '4K' })).toBe(29)
  expect(estimateTaskPoints(6, 'image', 2, 0, 2.000027)).toBe(26)
  expect(withStyleRefs(9, 3)).toBe(10)
  expect(videoBillResolution({ size: '1920*1080' })).toBe('1080P')
  expect(audioTaskSeconds({ duration: 10, segments: [{ text: 'x' }] }, '12345')).toBe(2)
  expect(audioTaskSeconds({ segments: [{ text: 'x', pause: 8 }, { text: 'y' }] })).toBe(1)
})

describe('imageChargeFactor', () => {
  const factors = { image_output_tier: { '1K': 1, '2K': 2 }, image_input_ratio: 0.5 }

  it('分辨率独立分档，旧倍率表兼容 4K', () => {
    expect(normalizePriceImageTier('1024x1024')).toBe('1K')
    expect(normalizePriceImageTier('2048*2048')).toBe('2K')
    expect(normalizePriceImageTier('2k')).toBe('2K')
    expect(normalizePriceImageTier('4K')).toBe('4K')
    expect(normalizePriceImageTier('3840x2160')).toBe('4K')
    expect(imageChargeFactor(factors, '4K')).toBe(2)
    expect(normalizePriceImageTier('2560x1440')).toBe('2K')
    expect(normalizePriceImageTier('1536x1024')).toBe('1K')
    expect(imageBillSize('seedream-4', '', '2K')).toBe('2K')
    expect(imageBillSize('seedream-4', '1024x1024', '2K')).toBe('1024x1024')
    expect(imageBillSize('openai/gpt-image-1', '', '2K')).toBe('')
    expect(imageBillSize('seedream-4', undefined, '1K')).toBe('')
    expect(imageBillSize('seedream-5.0-lite', undefined, '1K')).toBe('2K')
    expect(imageBillSize('gemini-3.1-flash-lite-image', undefined, '2K')).toBe('')
    expect(smartDurationSeconds([5, 10, 12])).toBe(12)
    expect(smartDurationSeconds(undefined)).toBe(15)
    expect(normalizePriceImageTier('', 2048, 2048)).toBe('2K')
    expect(normalizePriceImageTier('', 1024, 1024)).toBe('1K')
    expect(normalizePriceImageTier('')).toBe('1K')
  })

  it('尺寸档倍率 + 输入图加法倍率，和 billing.go 同一组数', () => {
    expect(imageChargeFactor(factors, '1024x1024', 0, 0, 0)).toBe(1)
    expect(imageChargeFactor(factors, '2048x2048', 0, 0, 0)).toBe(2)
    expect(imageChargeFactor(factors, '1024x1024', 0, 0, 2)).toBe(2)
    expect(imageChargeFactor(factors, '2048x2048', 0, 0, 1)).toBe(2.5)
    expect(estimateTaskPoints(10, 'image', 1, 0, imageChargeFactor(factors, '2048x2048', 0, 0, 1))).toBe(25)
  })

  it('没表 / 没档按 1，输入倍率只在有输入图时加', () => {
    expect(imageChargeFactor(null, '2048x2048', 0, 0, 3)).toBe(1)
    expect(imageChargeFactor({}, '2048x2048', 0, 0, 0)).toBe(1)
    expect(imageChargeFactor({ image_input_ratio: 0.5 }, '1024x1024', 0, 0, 0)).toBe(1)
    expect(imageChargeFactor({ image_input_ratio: 0.5 }, '1024x1024', 0, 0, 2)).toBe(2)
  })
})

describe('video reference image / audio output factors', () => {
  it('参考图倍率：ratio 与 (1 + add/秒数) × ratio', () => {
    const ratio = { resolution: { '720P': 1 }, reference_image_ratio: 1.5 }
    expect(priceFactorOf(ratio, '720P', false, 5, 0, '', true)).toBe(1.5)
    expect(priceFactorOf(ratio, '720P', false, 5, 0, '', false)).toBe(1)
    const timed = { resolution: { '720P': 1 }, reference_image_ratio: 1.2, reference_image_add_seconds: 3 }
    expect(priceFactorOf(timed, '720P', false, 6, 0, '', true)).toBeCloseTo(1.8, 6)
    expect(priceFactorOf(timed, '720P', false, 0, 0, '', true)).toBeCloseTo(1.92, 6)
  })

  it('输出音频再乘 audio_output_ratio，可与分辨率 / 参考图叠乘', () => {
    const audio = { resolution: { '720P': 1 }, audio_output_ratio: 1.3 }
    expect(priceFactorOf(audio, '720P', false, 5, 0, '', false, true)).toBeCloseTo(1.3, 6)
    expect(priceFactorOf(audio, '720P', false, 5, 0, '', false, false)).toBe(1)
    const combo = { resolution: { '1080P': 1.5 }, reference_image_ratio: 1.2, audio_output_ratio: 1.3 }
    expect(priceFactorOf(combo, '1080P', false, 5, 0, '', true, true)).toBeCloseTo(2.34, 6)
    expect(estimateTaskPoints(10, 'second', 1, 5, priceFactorOf(combo, '1080P', false, 5, 0, '', true, true))).toBe(117)
  })
})

describe('estimateAudioPoints', () => {
  it('按百万字符报价，汇总分段后取整，单段无音色按最终提示词', () => {
    for (const [chars, expected] of [[32, 1], [240, 1], [285, 1], [286, 2], [1000, 4], [10000, 35]] as const)
      expect(estimateAudioPoints(3500, 'million_chars', { audio_characters: 1 }, '🎙'.repeat(chars))).toBe(expected)
    const segments = [{ text: '一'.repeat(100), pause: 3 }, { text: '二'.repeat(100) }]
    expect(estimateAudioPoints(3500, 'million_chars', { segments }, '长'.repeat(1000))).toBe(1)
    expect(estimateAudioPoints(3500, 'million_chars', { segments: segments.slice(0, 1) }, '长'.repeat(1000))).toBe(4)
  })

  it('转写与合成独立，兼容按次和按秒的旧价', () => {
    const params = { transcribe: true, duration: 8 }
    expect(estimateAudioPoints(25000, 'million_seconds', params)).toBe(1)
    expect(estimateAudioPoints(25000, 'million_seconds', { ...params, duration: 40.1 })).toBe(2)
    expect(estimateAudioPoints(3, 'call', params)).toBe(3)
    expect(estimateAudioPoints(3, 'second', params)).toBe(24)
    expect(isGenerationModel({ type: 'audio', model: 'alias', abilities: ['transcribe'] })).toBe(false)
    expect(isGenerationModel({ type: 'audio', model: 'qwen-audio-3.0-realtime-plus' })).toBe(false)
    expect(isGenerationModel({ type: 'audio', model: 'qwen-audio-3.0-tts-plus' })).toBe(true)
  })
})

describe('estimateAudioSeconds', () => {
  it('语音转字幕按源时长预扣，缺失时按 60 秒，最长 20 分钟', () => {
    expect(audioTaskSeconds({ transcribe: true, duration: 72.4 })).toBe(73)
    expect(audioTaskSeconds({ transcribe: true, duration: 1800 })).toBe(1200)
    expect(audioTaskSeconds({ transcribe: true })).toBe(60)
    expect(audioTaskSeconds({ duration: 72.4 }, '一二三四五')).toBe(2)
  })

  it('分段按 rune/4 累加 + 段间 pause（默认 0.35），总和向上取整', () => {
    expect(estimateAudioSeconds({ segments: [{ text: '一二三四' }] })).toBe(1)
    expect(estimateAudioSeconds({ segments: [{ text: '一二三四' }, { text: '一二三四' }] })).toBe(3)
    expect(estimateAudioSeconds({ segments: [{ text: '一二三四', pause: 1 }, { text: '一二三四' }] })).toBe(3)
    expect(estimateAudioSeconds({ segments: [{ text: '一二三四五六七八' }, { text: '一二三四五六七八' }] })).toBe(5)
  })

  it('无分段按 text/4，至少 1，都没有按 5', () => {
    expect(estimateAudioSeconds({ text: '一二三四' })).toBe(1)
    expect(estimateAudioSeconds({ text: '一二三四五六七八' })).toBe(2)
    expect(estimateAudioSeconds({ text: '一' })).toBe(1)
    expect(estimateAudioSeconds({ segments: [{ text: '' }] })).toBe(1)
    expect(estimateAudioSeconds({})).toBe(5)
    expect(estimateAudioSeconds(null)).toBe(5)
  })
})

describe('countInputImages / paramBool', () => {
  it('图片张数：role 非空且非 reference_video/reference_audio 都算', () => {
    expect(countInputImages([{ role: 'image' }, { role: 'mask' }, { role: 'reference_video' }, { role: 'reference_audio' }, { role: '' }, {}])).toBe(2)
    expect(countInputImages(null)).toBe(0)
  })

  it('布尔口径：true / "true" / "1" / 非 0 数字', () => {
    expect(paramBool(true)).toBe(true)
    expect(paramBool('TRUE')).toBe(true)
    expect(paramBool('1')).toBe(true)
    expect(paramBool(2)).toBe(true)
    expect(paramBool(0)).toBe(false)
    expect(paramBool('false')).toBe(false)
    expect(paramBool(undefined)).toBe(false)
  })
})

describe('每日模型免费额度', () => {
  it('文本按次，配音按实际字符，转写按向上取整的秒数', () => {
    const row = { free_enabled: true, free_remaining: 2 }
    expect(modelFreeCovers({ ...row, free_quota_unit: 'call' }, {}, '', 2)).toBe(true)
    expect(modelFreeCovers({ ...row, free_quota_unit: 'call' }, {}, '', 3)).toBe(false)
    const audio = { ...row, free_quota_unit: 'character' as const }
    expect(modelFreeCovers(audio, {}, '你🙂')).toBe(true)
    expect(modelFreeCovers(audio, { audio_characters: 1 }, '你好吗')).toBe(false)
    expect(modelFreeCovers(audio, { segments: [{ text: ' 你' }, { text: '好' }] }, '忽略提示')).toBe(true)
    expect(modelFreeCovers({ ...row, free_quota_unit: 'second' }, { transcribe: true, duration: 2.01 })).toBe(false)
    expect(modelFreeCovers({ ...row, free_quota_unit: 'second' }, { transcribe: true, duration: 1.1 })).toBe(true)
  })

  it('新的一天恢复完整额度，关闭时保留配置但不抵扣', () => {
    const row = { daily_free_quota: 30, free_remaining: 0, free_day: '2000-01-01' }
    expect(freeRemaining({ ...row, free_enabled: true })).toBe(30)
    expect(freeRemaining({ ...row, free_enabled: false })).toBe(0)
  })
})

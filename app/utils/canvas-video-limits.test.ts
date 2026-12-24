import { describe, expect, it } from 'vitest'
import { firstFrameExcludedRoles, videoReferenceIssue, videoReferenceLimits } from './canvas-reference-support'
import { viralEffectiveResolution, viralParamOptions, viralReferenceWindow } from './canvas-viral'
import { buildCanvasTaskInputs } from './canvas-task-inputs'
import { canvasVideoSpec } from './canvas-video-spec'
import { estimateTaskPoints, priceFactorOf } from './model-price'

const detail = { params: { video: { properties: {
  duration: { enum: [-1, 2, 4, 8, 16], description: '输入视频总时长加输出时长不得超过20秒。' },
  resolution: { enum: ['480p', '720p'] },
  input_references: { media_constraints: {
    reference_video: { min_duration_seconds: 1, max_duration_seconds: 8, max_total_duration_seconds: 12, max_count: 2 },
  } },
} } } }

describe('按当前模型约束提交视频', () => {
  const limits = videoReferenceLimits(detail)
  it('H3 Max 的后台分辨率覆盖网关旧的 2K 枚举和默认值，按实际档位预估', () => {
    const max = {
      resolutions: ['480P', '768P'],
      params: { video: { properties: { resolution: { enum: ['2K', '768P'], default: '2K' } } } },
    }
    const spec = canvasVideoSpec(max)
    expect(spec.resolutions).toEqual(['480P', '768P'])
    expect(spec.resolutionDefault).toBe('480P')
    const factors = { resolution: { '480P': 1, '768P': 1.515152 } }
    expect(spec.resolutions.map(res => estimateTaskPoints(7, 'second', 1, 5, priceFactorOf(factors, res)))).toEqual([35, 54])
    const options = viralParamOptions(max)
    expect(options.resolutions).toEqual(spec.resolutions)
    expect(viralEffectiveResolution('2K', options)).toBe('480P')
    expect(canvasVideoSpec({ ...max, resolutions: ['768P', '2K'] }).resolutionDefault).toBe('2K')
  })

  it('后台配置与网关枚举仅大小写不同时保留网关写法和合法默认值', () => {
    const spec = canvasVideoSpec({
      resolutions: ['480P', '720P'],
      params: { video: { properties: { resolution: { enum: ['480p', '720p'], default: '720p' } } } },
    })
    expect(spec.resolutions).toEqual(['480p', '720p'])
    expect(spec.resolutionDefault).toBe('720p')
  })

  it('输出参数使用详情中的档位和大小写，详情没有时才用列表', () => {
    const options = viralParamOptions(detail, { durations: [5, 10], resolutions: ['1080P'] })
    expect(options.durations).toEqual([2, 4, 8, 16])
    expect(viralEffectiveResolution('1080P', options, ['1080P'])).toBe('720p')
    expect(viralParamOptions(null, { durations: [5, 10] }).durations).toEqual([5, 10])
    const spec = canvasVideoSpec({ params: { video: { properties: {
      duration: { description: '视频时长（秒）；Seedance 2.5 支持 4–30 或 -1（智能时长）' },
    } } } })
    expect(spec.durations[0]).toBe(4)
    expect(spec.durations.at(-1)).toBe(30)
    expect(spec.smartDuration).toBe(true)
  })

  it('仅在原片超长时裁剪，边界和尾部短镜头都遵守模型要求', () => {
    expect(viralReferenceWindow(8, { start: 0, end: 3 }, 2, limits)).toEqual({ start: 0, end: 8, trim: false })
    expect(viralReferenceWindow(28, { start: 10, end: 13 }, 4, limits)).toEqual({ start: 10, end: 13, trim: true })
    const tail = viralReferenceWindow(28, { start: 27.6, end: 28 }, 4, limits)!
    expect(tail.end).toBe(28)
    expect(tail.end - tail.start).toBeGreaterThanOrEqual(1)
    expect(viralReferenceWindow(28, { start: 0, end: 16 }, 16, limits)!.end).toBeLessThanOrEqual(4)
    expect(viralReferenceWindow(0.5, { start: 0, end: 0.5 }, 4, limits)).toBeNull()
    expect(viralReferenceWindow(28, { start: 0, end: 3 }, 4, videoReferenceLimits(null))?.trim).toBe(false)
  })

  it('分别校验单条、合计、输入加输出、数量和角色', () => {
    expect(videoReferenceIssue(detail, [8, 4], 8)).toBeNull()
    for (const durations of [[0.9], [8.01], [7, 6], [1, 1, 1]])
      expect(videoReferenceIssue(detail, durations, 4)).toBeTruthy()
    expect(videoReferenceIssue(detail, [8], 16)).toBeTruthy()
    const imageOnly = { params: { video: { ...detail.params.video, input: ['text', 'image'] } } }
    expect(videoReferenceIssue(imageOnly, [1], 4)?.key).toBe('canvas.shared.modelNoVideoInput')
    expect(firstFrameExcludedRoles({ params: { video: { properties: {
      input_references: { description: '首尾帧不可与 reference_* 混用' },
    } } } })?.has('reference_video')).toBe(true)
  })

  it('重新生成时只把原片换成已裁的片段，不替换用户另加的参考视频', () => {
    const data = { kind: 'video' as const, label: '', mode: 'idle' as const, content: '', prompt: '', viralSourceAssetId: 10, viralReferenceAssetId: 20 }
    const inputs = buildCanvasTaskInputs({ data }, 'reference', [], [
      { kind: 'video', assetId: 10, url: 'source' }, { kind: 'video', assetId: 30, url: 'other' },
    ])
    expect(inputs.map(item => item.asset_id)).toEqual([20, 30])
  })
})

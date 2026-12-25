import { describe, expect, it } from 'vitest'
import { canvasVideoExtraFields, canvasVideoSpec, resolveCanvasVideoSelection, videoDurationValues } from './canvas-video-spec'

describe('切换视频模型', () => {
  const spec = canvasVideoSpec({ params: { video: { properties: {
    aspect_ratio: { enum: ['adaptive', '16:9', '9:16'], default: '16:9' },
    resolution: { enum: ['480P', '720P', '1080P'], default: '1080P' },
    duration: { enum: [-1, 2, 5, 8], default: 5 },
  } } } })

  it('比例、分辨率和时长逐项保留，分辨率大小写按目标模型规范化', () => {
    expect(resolveCanvasVideoSelection(spec, { ratio: '9:16', resolution: '720p', duration: '8s' }))
      .toEqual({ ratio: '9:16', resolution: '720P', duration: '8s' })
    expect(resolveCanvasVideoSelection(spec, { ratio: '4:3', resolution: '720P', duration: 'auto' }))
      .toEqual({ ratio: 'adaptive', resolution: '720P', duration: 'auto' })
  })

  it('原档位不支持或为空时按下拉顺序选择第一项，智能排在固定秒数前面', () => {
    expect(videoDurationValues(spec)).toEqual(['auto', '2s', '5s', '8s'])
    for (const current of [
      { ratio: '21:9', resolution: '4K', duration: '15s' },
      { ratio: '', resolution: '', duration: '' },
    ]) {
      expect(resolveCanvasVideoSelection(spec, current))
        .toEqual({ ratio: 'adaptive', resolution: '480P', duration: 'auto' })
    }
  })

  it('不支持智能时长则改选第一档秒数，未声明的规格清空', () => {
    const fixed = canvasVideoSpec({ durations: [3, 5, 10], resolutions: ['720P'] })
    expect(resolveCanvasVideoSelection(fixed, { ratio: '9:16', resolution: '1080P', duration: 'auto' }))
      .toEqual({ ratio: '', resolution: '720P', duration: '3s' })
    expect(resolveCanvasVideoSelection(canvasVideoSpec(null), { ratio: '9:16', resolution: '1080P', duration: '5s' }))
      .toEqual({ ratio: '', resolution: '', duration: '' })
  })
})

describe('canvasVideoSpec', () => {
  it('详情未到时不提供通用档位', () => {
    const spec = canvasVideoSpec(null)
    expect(spec.ratios).toEqual([])
    expect(spec.ratiosDeclared).toBe(false)
    expect(spec.resolutions).toEqual([])
    expect(spec.durations).toEqual([])
    expect(spec.resolutionDefault).toBe('')
    expect(spec.ratioDefault).toBe('')
    expect(spec.audio).toBe('unknown')
    expect(spec.promptExtendDeclared).toBe(false)
    expect(spec.seedDeclared).toBe(false)
  })

  it('仅声明智能时长时不添加秒数，未声明默认值时不偏好固定档', () => {
    const spec = canvasVideoSpec({ params: { video: { properties: {
      duration: { enum: [-1] }, resolution: { enum: ['600p', '720P'] }, ratio: { enum: ['5:4', '16:9'] },
    } } } })
    expect(spec.durationDefault).toBe(-1)
    expect(spec.durations).toEqual([])
    expect(spec.resolutionDefault).toBe('600p')
    expect(spec.ratioDefault).toBe('5:4')
  })

  it('按万相视频参数表出比例、智能时长和附加开关', () => {
    const spec = canvasVideoSpec({
      params: {
        video: {
          properties: {
            aspect_ratio: { type: 'string', default: 'adaptive', enum: ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] },
            duration: { type: 'integer', default: 5, enum: [-1, 2, 3, 4, 5, 30] },
            resolution: { type: 'string', default: '1080P', enum: ['1080P', '720P', '480P'] },
            generate_audio: { type: 'boolean', default: true },
            prompt_extend: { type: 'boolean', default: true },
            watermark: { type: 'boolean', default: false },
            seed: { type: 'integer', min: -1, max: 2147483647 },
          },
        },
      },
    })
    expect(spec.ratios).toEqual(['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'])
    expect(spec.ratioDefault).toBe('adaptive')
    expect(spec.resolutions).toEqual(['1080P', '720P', '480P'])
    expect(spec.resolutionDefault).toBe('1080P')
    expect(spec.durations).toEqual([2, 3, 4, 5, 30])
    expect(spec.smartDuration).toBe(true)
    expect(spec.durationDefault).toBe(5)
    expect(spec.audio).toBe('show')
    expect(spec.audioDefault).toBe(true)
    expect(spec.promptExtendDeclared).toBe(true)
    expect(spec.watermarkDefault).toBe(false)
    expect(spec.seedDeclared).toBe(true)
    expect(spec.seedMin).toBe(-1)
  })

  it('参数表没有有声字段时不显示开关', () => {
    const spec = canvasVideoSpec({
      params: {
        video: {
          properties: {
            duration: { min: 4, max: 8 },
          },
        },
      },
    })
    expect(spec.audio).toBe('hide')
    expect(spec.durations).toEqual([4, 5, 6, 7, 8])
    expect(spec.ratiosDeclared).toBe(false)
  })

  it('参数卡没画的字段跟图片一样出控件，比例和素材表不重复', () => {
    const fields = canvasVideoExtraFields({
      params: {
        video: {
          properties: {
            aspect_ratio: { type: 'string', enum: ['16:9'] },
            input_references: { type: 'array' },
            return_last_frame: { type: 'boolean', default: false },
            mode: { type: 'string', enum: ['std', 'pro'] },
          },
        },
      },
    })
    expect(fields.map(field => field.name)).toEqual(['return_last_frame'])
    expect(fields[0]).toMatchObject({ kind: 'boolean', defaultValue: false })
  })
})

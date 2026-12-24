import { describe, expect, it } from 'vitest'
import { nodeGeneratePatch, nodeRatio, pickNodeParams } from './canvas-node-params'
import { canvasImageSpec } from './canvas-image-spec'
import { canvasVideoExtraFields } from './canvas-video-spec'

describe('nodeRatio', () => {
  it('兼容动态比例字段，优先使用画布已选比例', () => {
    expect(nodeRatio({ aspect_ratio: '9:16' })).toBe('9:16')
    expect(nodeRatio({ ratio: '  ', aspect_ratio: '3:4' })).toBe('3:4')
    expect(nodeRatio({ ratio: '16:9', aspect_ratio: 'adaptive' })).toBe('16:9')
    expect(nodeRatio(null)).toBeUndefined()
  })
})

describe('pickNodeParams', () => {
  it('只留 Inspector 会读的键，空值丢掉', () => {
    expect(pickNodeParams({ ratio: '9:16', clarity: '2K', count: 4, camera: 'push', seed: 1, resolution: '', duration: 5, lang: 'en', voice: 'nova', audioKind: 'bgm', mood: 'pulse' }))
      .toEqual({ ratio: '9:16', clarity: '2K', duration: 5, lang: 'en', voice: 'nova', audioKind: 'bgm', mood: 'pulse' })
  })

  it('没有可记的参数返回 undefined', () => {
    expect(pickNodeParams({ count: 2 })).toBeUndefined()
    expect(pickNodeParams(null)).toBeUndefined()
  })
})

describe('nodeGeneratePatch', () => {
  it('保留模型参数卡上的开关、数值和文本，过滤未声明字段及一次性参数', () => {
    const fields = canvasImageSpec({ params: { image: { properties: {
      enable_thinking: { type: 'boolean' }, strength: { type: 'number' }, negative_prompt: { type: 'string' },
      seed: { type: 'integer' }, n: { type: 'integer' },
    } } } }).fields
    const values = { ratio: '3:4', enable_thinking: false, strength: 0, negative_prompt: '模糊' }
    expect(nodeGeneratePatch('image', { ...values, seed: 123, count: 2, n: 2, other: 1 }, fields).params).toEqual(values)
  })

  it('视频再次打开仍有明确关闭的返回尾帧选项', () => {
    const fields = canvasVideoExtraFields({ params: { video: { properties: { return_last_frame: { type: 'boolean' } } } } })
    const values = { ratio: '9:16', audio: false, duration: -1, return_last_frame: false }
    expect(nodeGeneratePatch('video', values, fields).params).toEqual(values)
  })

  it('模型与参数都有就都记', () => {
    expect(nodeGeneratePatch('kling-v1', { mode: 'i2v', ratio: '16:9', count: 1 }))
      .toEqual({ model: 'kling-v1', params: { mode: 'i2v', ratio: '16:9' } })
  })

  it('没有参数时不覆盖节点上原有的 params', () => {
    expect(nodeGeneratePatch('gpt-image-1', { count: 3 })).toEqual({ model: 'gpt-image-1' })
    expect(nodeGeneratePatch('', null)).toEqual({})
  })
})

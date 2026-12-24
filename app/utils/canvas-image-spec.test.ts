import { describe, expect, it } from 'vitest'
import { canvasImageFrame, canvasImageSpec, canvasPanoramaSizes, canvasParamEnum } from './canvas-image-spec'

describe('canvasImageSpec', () => {
  it('Gemini 的清晰度与计费档一致，0.5K 仅限方图', () => {
    const sizes = ['512x512', '1024x1024', '2048x2048', '4096x4096', '1792x1024', '2560x1440', '3840x2160']
    const frame = canvasImageFrame({ params: { image: { properties: { size: { enum: sizes } } } } })
    expect(frame.claritiesFor?.('1:1')).toEqual(['0.5K', '1K', '2K', '4K'])
    expect(frame.claritiesFor?.('16:9')).toEqual(['1K', '2K', '4K'])
    expect(frame.sizeFor('1:1', '0.5K')).toBe('512x512')
    expect(frame.sizeFor('16:9', '4K')).toBe('3840x2160')
    expect(frame.sizeFor('16:9', '2K')).toBe('2560x1440')
  })

  it('GPT Image 2.5 的自定义尺寸两边都是 16 的倍数', () => {
    const frame = canvasImageFrame({ model: 'gpt-image-2.5-flare', params: { image: { properties: {
      size: { type: 'string', description: '1024x1024 to 3840x2160' },
    } } } })
    for (const ratio of frame.ratios) {
      for (const tier of frame.clarities)
        expect(frame.sizeFor(ratio, tier).split('x').every(n => Number(n) % 16 === 0)).toBe(true)
    }
  })

  it('详情没有图片参数时沿用检查器原来的画质和比例', () => {
    expect(canvasImageSpec(null).declared).toBe(false)
    expect(canvasImageSpec({ params: { image: { properties: { prompt: { type: 'string' }, stream: { type: 'boolean' } } } } }).declared).toBe(false)
  })

  it('按通义图像参数表出尺寸、输出格式和组图，跳过参考图和返回格式', () => {
    const spec = canvasImageSpec({
      params: {
        image: {
          properties: {
            images: { type: 'array' },
            prompt: { type: 'string' },
            response_format: { type: 'string', enum: ['url', 'b64_json'], default: 'url' },
            stream: { type: 'boolean', default: false },
            optimize_prompt_options: { type: 'object' },
            output_format: { type: 'string', default: 'jpeg', enum: ['jpeg', 'png'] },
            sequential_image_generation: { type: 'string', default: 'disabled', enum: ['disabled', 'auto'] },
            size: { type: 'string', default: '2048x2048' },
          },
        },
      },
    })
    expect(spec.declared).toBe(true)
    expect(spec.fields.map(field => field.name)).toEqual(['size', 'output_format', 'sequential_image_generation'])
    expect(spec.fields[0]).toMatchObject({ kind: 'select', label: '尺寸', defaultValue: '2048x2048', options: ['2048x2048', '1024x1024', '1536x1024', '1024x1536'] })
    expect(spec.fields[1]).toMatchObject({ kind: 'select', options: ['jpeg', 'png'], defaultValue: 'jpeg' })
    expect(spec.fields[2]?.defaultValue).toBe('disabled')
  })

  it('Qwen 没给枚举时按说明里的上限出分辨率，默认用最大方图', () => {
    const spec = canvasImageSpec({
      params: {
        image: {
          properties: {
            size: { type: 'string', description: 'Output resolution in width x height format (e.g. 1024x1024); auto is also supported. Pixel area from 512x512 to 2048x2048' },
            n: { type: 'integer', default: 1, min: 1, max: 6 },
          },
        },
      },
    })
    expect(spec.fields.map(field => field.name)).toEqual(['size'])
    expect(spec.fields[0]).toMatchObject({
      kind: 'select',
      options: ['1024x1024', '1536x1024', '1024x1536', '2048x2048'],
      defaultValue: '2048x2048',
    })
  })

  it('没给默认值的种子留空，不把 0 当成用户选的种子', () => {
    const spec = canvasImageSpec({
      params: {
        image: {
          properties: {
            seed: { type: 'integer', min: 0, max: 2147483647 },
            enable_thinking: { type: 'boolean', default: true },
            negative_prompt: { type: 'string' },
          },
        },
      },
    })
    expect(spec.fields.find(field => field.name === 'seed')).toMatchObject({ kind: 'number', defaultValue: '' })
    expect(spec.fields.find(field => field.name === 'enable_thinking')?.label).toBe('思考模式')
    expect(spec.fields.find(field => field.name === 'negative_prompt')?.label).toBe('反向提示词')
  })

  it('尺寸有枚举时做成下拉', () => {
    const spec = canvasImageSpec({
      params: {
        image: {
          properties: {
            size: { type: 'string', default: '2048x2048', enum: ['2048x2048', '4096x4096'] },
          },
        },
      },
    })
    expect(spec.fields[0]).toMatchObject({ kind: 'select', options: ['2048x2048', '4096x4096'] })
  })
})

describe('canvasImageFrame', () => {
  it('Qwen 用比例和清晰度，2K 的 16:9 落在像素范围里', () => {
    const frame = canvasImageFrame({
      params: {
        image: {
          properties: {
            size: { type: 'string', description: 'Pixel area from 512x512 to 2048x2048' },
          },
        },
      },
    })
    expect(frame.active).toBe(true)
    expect(frame.ratios).toEqual(['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9'])
    expect(frame.clarities).toEqual(['1K', '2K'])
    expect(frame.clarityDefault).toBe('2K')
    expect(frame.sizeFor('1:1', '2K')).toBe('2048x2048')
    const wide = frame.sizeFor('16:9', '2K')
    const [w = 0, h = 0] = wide.split('x').map(Number)
    expect(w / h).toBeCloseTo(16 / 9, 1)
    expect(w * h).toBeLessThanOrEqual(2048 * 2048)
    expect(w * h).toBeGreaterThan(1024 * 1024)
  })

  it('枚举尺寸只留下对应比例，不再另造清晰度', () => {
    const frame = canvasImageFrame({
      params: {
        image: {
          properties: {
            size: { type: 'string', enum: ['1024x1024', '1536x1024', '1024x1536'] },
          },
        },
      },
    })
    expect(frame.ratios).toEqual(['1:1', '3:2', '2:3'])
    expect(frame.clarities).toEqual([])
    expect(frame.sizeFor('3:2', '2K')).toBe('1536x1024')
    expect(frame.sizeFor('16:9', '2K')).toBe('')
  })
})

describe('canvasPanoramaSizes', () => {
  it('Qwen 像素范围装得下时用 2048x1024', () => {
    expect(canvasPanoramaSizes({
      params: {
        image: {
          properties: {
            size: { type: 'string', description: 'Pixel area from 512x512 to 2048x2048' },
          },
        },
      },
    })).toEqual(['2048x1024'])
  })

  it('枚举里没有 2:1 就不补一个写死的尺寸', () => {
    expect(canvasPanoramaSizes({
      params: {
        image: {
          properties: {
            size: { type: 'string', enum: ['1024x1024', '1536x1024', '1024x1536'] },
          },
        },
      },
    })).toEqual([])
  })

  it('枚举里的 2:1 按面积从大到小', () => {
    expect(canvasPanoramaSizes({
      params: {
        image: {
          properties: {
            size: { type: 'string', enum: ['1024x512', '2048x1024', '1024x1024'] },
          },
        },
      },
    })).toEqual(['2048x1024', '1024x512'])
  })
})

describe('canvasParamEnum', () => {
  it('读音频音色枚举和默认值', () => {
    const spec = canvasParamEnum({
      params: {
        audio: {
          properties: {
            voice: { type: 'string', default: 'longanlingxin', enum: ['longanlingxin', 'longanlufeng'] },
          },
        },
      },
    }, 'audio', 'voice')
    expect(spec).toEqual({ values: ['longanlingxin', 'longanlufeng'], defaultValue: 'longanlingxin' })
  })
})

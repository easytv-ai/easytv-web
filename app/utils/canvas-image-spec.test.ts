import { describe, expect, it } from 'vitest'
import { canvasAudioFields, canvasFieldParams, canvasImageSpec, resolveCanvasImageSize, validCustomSize } from './canvas-image-spec'

describe('canvasImageSpec', () => {
  it.each([
    '输出分辨率，格式 宽x高（如1024x1024），亦支持 auto；像素面积512x512至2048x2048',
    'Output resolution in width x height format (e.g. 1024x1024); auto is also supported. Pixel area from 512x512 to 2048x2048',
  ])('旧版 Qwen 3.0 Pro 详情也显示 Playground 的预设和自定义宽高：%s', (description) => {
    const size = { type: 'string', description }
    const { fields } = canvasImageSpec({ model: 'qwen-image-3.0-pro', params: { image: { properties: { size } } } })
    const field = fields[0]!
    expect(field.options).toEqual(['1024x1024', '1536x1024', '1024x1536', '2048x2048', 'auto'])
    expect(field.defaultValue).toBe('1024x1024')
    expect(field.sizeSpec).toMatchObject({ allow_custom: true, min_pixels: 262144, max_pixels: 4194304 })
    expect(resolveCanvasImageSize(field, '4096x4096')).toBe('1024x1024')
    expect(resolveCanvasImageSize(field, '896x1280')).toBe('896x1280')
    expect(canvasFieldParams(fields, { size: '896x1280' })).toEqual({ size: '896x1280' })
  })

  it('Qwen 优先使用网关明确下发的尺寸，含空列表', () => {
    for (const size_presets of [[], ['832x1216']]) {
      const size = { size_presets, size_spec: { allow_custom: true } }
      const { fields } = canvasImageSpec({ model: 'qwen-image-3.0-pro', params: { image: { properties: { size } } } })
      expect(fields[0]?.options).toEqual(size_presets)
    }
  })

  it('切换到固定尺寸模型保留共有值，旧值不支持或为空时提交第一项，优先于模型默认值', () => {
    const size = { enum: ['auto', '1024x1024', '1536x1024', '1024x1536'], default: '1536x1024' }
    const { fields } = canvasImageSpec({ params: { image: { properties: { size } } } })
    const field = fields[0]!
    expect(resolveCanvasImageSize(field, '1024x1536')).toBe('1024x1536')
    for (const previous of ['2048x2048', '', undefined]) {
      const selected = resolveCanvasImageSize(field, previous)
      expect(selected).toBe('auto')
      expect(canvasFieldParams(fields, { size: selected })).toEqual({ size: 'auto' })
    }
  })

  it('GPT Image 2.5 的尺寸说明不产生比例、清晰度或预设尺寸', () => {
    const { fields } = canvasImageSpec({ model: 'gpt-image-2.5-flare', params: { image: { properties: {
      size: { type: 'string', description: '1024x1024 to 3840x2160', default: 'auto' },
      quality: { enum: ['auto', 'low', 'medium', 'high', 'max'], default: 'auto' },
    } } } })
    expect(fields.map(f => f.name)).toEqual(['size', 'quality'])
    expect(fields[0]).toMatchObject({ kind: 'text', options: [], defaultValue: 'auto' })
    expect(canvasFieldParams(fields, { size: 'auto', quality: 'max', ratio: '9:16', clarity: '2K' })).toEqual({ size: 'auto', quality: 'max' })
    expect(canvasFieldParams([], { size: '1536x2736', quality: 'std', clarity: '2K' })).toEqual({})
  })

  it('Qwen 3.0 与网关共用推荐尺寸，auto 和范围内的自定义宽高可以直接提交', () => {
    const presets = ['1024x1024', '1536x1024', '1024x1536', '2048x2048']
    const size = {
      type: 'string', size_presets: presets,
      size_spec: { allow_custom: true, allow_auto: true, min_pixels: 262144, max_pixels: 4194304 },
    }
    const { fields } = canvasImageSpec({ model: 'qwen-image-3.0-pro', params: { image: { properties: { size } } } })
    expect(fields).toHaveLength(1)
    expect(fields[0]).toMatchObject({ defaultValue: presets[0], options: [...presets, 'auto'] })
    for (const value of [...presets, 'auto', '512x512', '1152x2048'])
      expect(canvasFieldParams(fields, { size: value })).toEqual({ size: value })
    for (const value of ['256x256', '2049x2048', '0x2000', 'x1024', '1024x', '1K'])
      expect(canvasFieldParams(fields, { size: value })).toEqual({})
  })

  it('旧网关只给自定义范围时过滤推荐值，保留合法默认值并校验边长、比例、步长', () => {
    const spec = { allow_custom: true, min_width: 480, max_height: 2048, min_ratio: 0.5, max_ratio: 2, multiple_of: 16 }
    const size = { size_spec: spec, default: '768x1024' }
    const { fields } = canvasImageSpec({ params: { image: { properties: { size } } } })
    expect(fields[0]).toMatchObject({ options: ['1024x1024', '1536x1024', '1024x1536', '2048x2048'], defaultValue: '768x1024' })
    expect(validCustomSize('768x1024', spec)).toBe(true)
    for (const value of ['auto', '480x1024', '769x1024', '1024x480', '2048x2064', '464x464'])
      expect(validCustomSize(value, spec)).toBe(false)
  })

  it('Image 2 共用枚举中的预设，说明中的自定义宽高受倍数和比例限制', () => {
    const size = {
      enum: ['auto', '1024x1024', '1536x1024', '1024x1536'],
      description: '支持任意 WIDTHxHEIGHT（边长需被 16 整除，宽高比 1:3 到 3:1）。',
    }
    const { fields } = canvasImageSpec({ params: { image: { properties: { size } } } })
    const field = fields[0]!
    expect(field.options).toEqual(['1024x1024', '1536x1024', '1024x1536', 'auto'])
    expect(field.sizeSpec).toMatchObject({ allow_custom: true, allow_auto: true, multiple_of: 16, min_ratio: 1 / 3, max_ratio: 3 })
    expect(resolveCanvasImageSize(field, '1536*1024')).toBe('1536x1024')
    expect(resolveCanvasImageSize(field, '2048x2048')).toBe('2048x2048')
    expect(resolveCanvasImageSize(field, '2049x2048')).toBe('1024x1024')
    expect(canvasFieldParams(fields, { size: '4096x1024' })).toEqual({})
  })

  it.each([
    '可用 auto、标准尺寸如 1024x1024，或任意 WIDTHxHEIGHT（宽高须被 16 整除、宽高比 1:3 至 3:1，最大 3840x2160）。',
    'Supports auto or any WIDTHxHEIGHT (width and height divisible by 16, aspect ratio from 1:3 to 3:1, up to 3840x2160).',
  ])('Image 2.5 从约束生成快捷尺寸并校验最大宽高：%s', (description) => {
    const { fields } = canvasImageSpec({ params: { image: { properties: { size: { description } } } } })
    expect(fields[0]?.options).toEqual(['1024x1024', '1536x1024', '1024x1536', '2048x2048', 'auto'])
    expect(fields[0]?.sizeSpec).toMatchObject({ max_width: 3840, max_height: 2160, multiple_of: 16 })
    expect(resolveCanvasImageSize(fields[0]!, '3840x2160')).toBe('3840x2160')
    expect(resolveCanvasImageSize(fields[0]!, '2160x3840')).toBe('1024x1024')
  })

  it('MiniMax 的文字档位可以提交，明确不支持档位的 Qwen 2.0 仅输入宽高', () => {
    const size = {
      size_spec: { allow_custom: true, min_pixels: 655360, max_pixels: 20000000, min_ratio: 0.3333, max_ratio: 3 },
      default: '2560x1440', description: '支持 1K/2K/4K 与自定义像素宽高。',
    }
    const { fields } = canvasImageSpec({ params: { image: { properties: { size } } } })
    expect(fields[0]?.options).toEqual(['1024x1024', '1536x1024', '1024x1536', '2048x2048', '1K', '2K', '4K'])
    expect(canvasFieldParams(fields, { size: '4K' })).toEqual({ size: '4K' })
    const qwen = { default: '2048x2048', description: '只接受完整宽高，不支持 1K/2K/3K/4K 预设档位。' }
    const field = canvasImageSpec({ params: { image: { properties: { size: qwen } } } }).fields[0]!
    expect(field.options).toEqual([])
    expect(field.sizeSpec?.allow_custom).toBe(true)
    expect(resolveCanvasImageSize(field, '4K')).toBe('2048x2048')
  })

  it('结构化约束优先，推荐值使用指定分隔符，按模型允许的面积和比例筛选', () => {
    const size = {
      description: '支持 auto，最大 512x512',
      size_spec: { allow_custom: true, separator: '*', max_pixels: 2000000, min_ratio: 1.2, multiple_of: 16 },
    }
    const { fields } = canvasImageSpec({ params: { image: { properties: { size } } } })
    expect(fields[0]?.options).toEqual(['1536*1024'])
    expect(resolveCanvasImageSize(fields[0]!, '1280x720')).toBe('1280*720')
  })

  it('不改写尺寸枚举，独立展示网关声明的比例和清晰度', () => {
    const sizes = ['auto', '1536x2736', '768*1280', '4096x4096']
    const { fields } = canvasImageSpec({ params: { image: { properties: {
      size: { enum: sizes }, clarity: { enum: ['original', '3K'], default: 'original' },
      aspect_ratio: { enum: ['7:5'] }, quality: { enum: ['medium', 'max'] },
    } } } })
    expect(fields[0]).toMatchObject({ options: sizes, defaultValue: '' })
    expect(fields.find(field => field.name === 'clarity')).toMatchObject({ options: ['original', '3K'], defaultValue: 'original' })
    expect(canvasFieldParams(fields, { clarity: '3K', quality: 'std', aspect_ratio: '7:5', size: '2K' })).toEqual({ clarity: '3K', aspect_ratio: '7:5' })
  })

  it('详情没有图片参数时不显示画质、清晰度和比例', () => {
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
    expect(spec.fields[0]).toMatchObject({ kind: 'text', label: '尺寸', defaultValue: '2048x2048', options: [] })
    expect(spec.fields[1]).toMatchObject({ kind: 'select', options: ['jpeg', 'png'], defaultValue: 'jpeg' })
    expect(spec.fields[2]?.defaultValue).toBe('disabled')
  })

  it('没有枚举、范围或默认值时保留空输入框', () => {
    const spec = canvasImageSpec({
      params: {
        image: {
          properties: {
            size: { type: 'string', description: 'Output resolution (e.g. 1024x1024)' },
            n: { type: 'integer', default: 1, min: 1, max: 6 },
          },
        },
      },
    })
    expect(spec.fields.map(field => field.name)).toEqual(['size'])
    expect(spec.fields[0]).toMatchObject({
      kind: 'text',
      options: [],
      defaultValue: '',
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

describe('全景尺寸', () => {
  it('只保留网关返回的 2:1 尺寸，支持手填但不从文字范围补值', () => {
    const sizes = (size: object) => canvasImageSpec({ params: { image: { properties: { size } } } }, true).fields
    expect(sizes({ type: 'string', description: '512x512 to 2048x2048' })[0]).toMatchObject({ kind: 'text', defaultValue: '' })
    expect(sizes({ enum: ['1024x1024'] })).toEqual([])
    expect(sizes({ enum: ['1024x512', '2048x1024', '1024x1024'] })[0]?.options).toEqual(['1024x512', '2048x1024'])
  })
})

describe('canvasAudioFields', () => {
  it('读音频音色枚举和默认值', () => {
    const spec = canvasAudioFields({
      params: {
        audio: {
          properties: {
            voice: { type: 'string', default: 'longanlingxin', enum: ['longanlingxin', 'longanlufeng'] },
          },
        },
      },
    })
    expect(spec[0]).toMatchObject({ name: 'voice', options: ['longanlingxin', 'longanlufeng'], defaultValue: 'longanlingxin' })
  })
})

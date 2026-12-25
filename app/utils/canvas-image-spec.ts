import { isPanoramaRatio } from '~/utils/canvas-node-kinds'

/**
 * 画布图片参数卡：按模型详情 params.image.properties 出控件。
 * 跟模型广场一样，提示词、参考图、流式和返回格式不进参数区。
 * 优先使用结构化声明，兼容旧网关只在说明里提供尺寸限制的情况。
 */

export type CanvasImageFieldKind = 'select' | 'boolean' | 'text' | 'number'

export interface ImageSizeSpec {
  allow_custom?: boolean
  allow_auto?: boolean
  separator?: string
  multiple_of?: number
  min_width?: number
  max_width?: number
  min_height?: number
  max_height?: number
  min_pixels?: number
  max_pixels?: number
  min_ratio?: number
  max_ratio?: number
}

export interface CanvasImageField {
  name: string
  kind: CanvasImageFieldKind
  /** 中文文案键，交给 t() */
  label: string
  options: string[]
  defaultValue: string | boolean | number
  min?: number
  max?: number
  sizeSpec?: ImageSizeSpec
}

export interface CanvasImageSpec {
  declared: boolean
  fields: CanvasImageField[]
}

const IMAGE_KEYS = ['image', 'images', 'image_generation']
const AUDIO_KEYS = ['audio', 'speech', 'tts', 'audio_speech']
const SKIP = new Set([
  'model',
  'messages',
  'prompt',
  'input',
  'instructions',
  'input_references',
  'images',
  'image',
  'mask',
  'file',
  'files',
  'stream',
  'partial_images',
  'webhook_url',
  'metadata',
  'response_format',
  'user',
  'safety_identifier',
])

const LABEL_KEYS: Record<string, string> = {
  size: '尺寸',
  clarity: '清晰度',
  resolution: '分辨率',
  n: '数量',
  quality: '画质',
  background: '背景',
  output_format: '输出格式',
  output_compression: '压缩',
  moderation: '审核',
  aspect_ratio: '比例',
  ratio: '比例',
  sequential_image_generation: '组图',
  seed: '种子',
  watermark: '水印',
  voice: '音色',
  enable_thinking: '思考模式',
  negative_prompt: '反向提示词',
  prompt_extend: '提示词智能改写',
  prompt_extend_mode: '改写方式',
}

const FIELD_ORDER = [
  'size',
  'n',
  'quality',
  'aspect_ratio',
  'ratio',
  'background',
  'output_format',
  'output_compression',
  'moderation',
  'sequential_image_generation',
  'seed',
  'watermark',
]

type ParamProp = {
  type?: string
  enum?: unknown[]
  default?: unknown
  min?: unknown
  max?: unknown
  description?: string
  size_spec?: ImageSizeSpec
  size_presets?: unknown[]
}

export function imageSizeParts(value: string) {
  const match = /^(\d*)[xX*×](\d*)$/.exec(value)
  return { width: match?.[1] || '', height: match?.[2] || '' }
}

export function validCustomSize(value: string, spec: ImageSizeSpec) {
  if (value === 'auto')
    return spec.allow_auto === true
  const parts = imageSizeParts(value)
  const w = Number(parts.width)
  const h = Number(parts.height)
  const within = (n: number, min?: number, max?: number) => (min == null || n >= min) && (max == null || n <= max)
  return w > 0 && h > 0 && Number.isSafeInteger(w * h)
    && within(w, spec.min_width, spec.max_width) && within(h, spec.min_height, spec.max_height)
    && within(w * h, spec.min_pixels, spec.max_pixels) && within(w / h, spec.min_ratio, spec.max_ratio)
    && (!spec.multiple_of || (w % spec.multiple_of === 0 && h % spec.multiple_of === 0))
}

export function isPanoramaSizeText(size: string) {
  const { width, height } = imageSizeParts(size)
  return isPanoramaRatio(Number(width), Number(height))
}

/** 切换模型时保留可用尺寸，不匹配时按面板顺序选第一项。 */
export function resolveCanvasImageSize(field: CanvasImageField, raw: unknown, panorama = false) {
  const value = String(raw ?? '').trim()
  const normalized = value.replace(/(\d)[xX*×](?=\d)/, field.sizeSpec?.separator === '*' ? '$1*' : '$1x')
  const listed = field.options.find(item => item.toLowerCase() === value.toLowerCase() || item === normalized)
  if (listed)
    return listed
  if (field.sizeSpec?.allow_custom && validCustomSize(value, field.sizeSpec) && (!panorama || isPanoramaSizeText(value)))
    return normalized
  return field.options[0] || String(field.defaultValue)
}

type DetailLike = {
  model?: string
  params?: Record<string, { properties?: Record<string, unknown> }>
} | null | undefined

function propertiesOf(detail: DetailLike, keys: string[]): Record<string, ParamProp> | null {
  const params = detail?.params
  if (!params)
    return null
  for (const key of keys) {
    const properties = params[key]?.properties
    if (properties && Object.keys(properties).length)
      return properties as Record<string, ParamProp>
  }
  return null
}

function enumStrings(prop: ParamProp | undefined): string[] {
  if (!Array.isArray(prop?.enum))
    return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of prop.enum) {
    const value = String(item ?? '').trim()
    const key = value.toLowerCase()
    if (!value || seen.has(key))
      continue
    seen.add(key)
    out.push(value)
  }
  return out
}

function fieldLabel(name: string, prop: ParamProp): string {
  if (LABEL_KEYS[name])
    return LABEL_KEYS[name]
  const desc = String(prop.description ?? '').trim().split(/[，,。；;]/)[0]?.trim() || ''
  if (desc && desc.length <= 12 && /[\u4e00-\u9fff]/.test(desc))
    return desc
  return name
}

// 模型详情会随 Accept-Language 翻译。仅解析尺寸字段中的明确约束，单个示例不代表范围。
function legacyImageSizeSpec(text: string): ImageSizeSpec {
  const spec: ImageSizeSpec = {}
  const area = /(?:像素面[积積]|pixel area|ピクセル面積|surface en pixels|площадь в пикселях|diện tích điểm ảnh)[^\d]{0,20}(\d{2,5})\s*[x*×]\s*(\d{2,5})\s*(?:至|到|~|～|—|–|-|to|から|à|до|đến)\s*(\d{2,5})\s*[x*×]\s*(\d{2,5})/i.exec(text)
  if (area) {
    const a = Number(area[1]) * Number(area[2])
    const b = Number(area[3]) * Number(area[4])
    spec.min_pixels = Math.min(a, b)
    spec.max_pixels = Math.max(a, b)
  }
  const max = /(?:最大|至多|上限|max(?:imum)?|up to|jusqu'à|максимум|tối đa)\s*(\d{2,5})\s*[x*×]\s*(\d{2,5})/i.exec(text)
  if (max) {
    spec.max_width = Number(max[1])
    spec.max_height = Number(max[2])
  }
  const ratio = /(\d{1,3})\s*[:：]\s*(\d{1,3})\s*(?:至|到|~|～|—|–|-|to|and|から|à|до|đến)\s*(\d{1,3})\s*[:：]\s*(\d{1,3})/i.exec(text)
  if (ratio) {
    const a = Number(ratio[1]) / Number(ratio[2])
    const b = Number(ratio[3]) / Number(ratio[4])
    if (a > 0 && b > 0 && Number.isFinite(a + b)) {
      spec.min_ratio = Math.min(a, b)
      spec.max_ratio = Math.max(a, b)
    }
  }
  const step = /(\d{1,4})\s*(?:整除|[的の]?倍[数數]|で割り切れ)|(?:divisible by|multiple of|divisibles? par|кратны|chia hết cho)\s+(\d{1,4})/i.exec(text)
  if (step)
    spec.multiple_of = Number(step[1] || step[2])
  if (Object.keys(spec).length || /任意|自定[义義]|width\s*x\s*height|[宽寬]\s*[x*×]\s*高/i.test(text))
    spec.allow_custom = true
  if (/\bauto\b/i.test(text))
    spec.allow_auto = true
  return spec
}

function imageSizeProperty(prop: ParamProp): ParamProp {
  const text = prop.description || ''
  const options = enumStrings(prop)
  const spec = { ...(prop.size_spec ?? legacyImageSizeSpec(text)) }
  const fallback = String(prop.default ?? '')
  if (spec.allow_custom == null && !options.length && imageSizeParts(fallback).width)
    spec.allow_custom = true
  if (!spec.allow_custom)
    return prop
  if (options.includes('auto') || fallback === 'auto')
    spec.allow_auto = true

  const dimensions = options.filter(value => imageSizeParts(value).width)
  const labels = options.filter(value => !imageSizeParts(value).width)
  // 只补明确支持的档位，避免把“不支持 1K/2K”当作可选项。
  const tiers = /(?:支持|支援|supports?|prend en charge|поддерживаются|hỗ trợ)\s*((?:\d+(?:\.\d+)?K\s*[/、,，]\s*)+\d+(?:\.\d+)?K)/i.exec(text)
    ?? /((?:\d+(?:\.\d+)?K\s*\/\s*)+\d+(?:\.\d+)?K)[^。]*をサポート/i.exec(text)
  if (tiers && !/不支持|不支援|not support/i.test(text))
    labels.push(...tiers[1]!.toUpperCase().split(/\s*[/、,，]\s*/))

  // 与 Playground 一致，网关的显式列表（包括空列表）优先，旧版推荐值须通过模型校验。
  const bounded = Object.values(spec).some(value => typeof value === 'number' && value > 0)
  const common = bounded ? ['1024x1024', '1536x1024', '1024x1536', '2048x2048'] : []
  const presets = prop.size_presets ?? (dimensions.length ? [] : common.map(value => value.replace('x', spec.separator === '*' ? '*' : 'x')))
  return { ...prop, size_spec: spec, size_presets: presets, enum: [...dimensions, ...labels] }
}

function buildField(name: string, prop: ParamProp, skip: Set<string>): CanvasImageField | null {
  if (skip.has(name))
    return null
  const type = String(prop.type || '').toLowerCase()
  if (type === 'object' || type === 'array')
    return null
  const options = enumStrings(prop)
  const label = fieldLabel(name, prop)
  if (name === 'size' && prop.size_spec?.allow_custom) {
    const spec = prop.size_spec
    const presets = enumStrings({ enum: prop.size_presets }).filter(value => validCustomSize(value, spec))
    const choices = [...new Set([...presets, ...options])]
    if (spec.allow_auto && !choices.includes('auto'))
      choices.push('auto')
    const raw = String(prop.default ?? '').trim()
    const defaultValue = choices.includes(raw) || validCustomSize(raw, spec) ? raw : choices[0] || ''
    return { name, kind: 'text', label, options: choices, defaultValue, sizeSpec: spec }
  }
  if (options.length) {
    const raw = String(prop.default ?? '').trim()
    const hit = options.find(item => item.toLowerCase() === raw.toLowerCase())
    return {
      name,
      kind: 'select',
      label,
      options,
      defaultValue: hit || '',
    }
  }
  if (type === 'boolean') {
    return {
      name,
      kind: 'boolean',
      label,
      options: [],
      defaultValue: typeof prop.default === 'boolean' ? prop.default : '',
    }
  }
  if (type === 'integer' || type === 'number') {
    const min = Number(prop.min)
    const max = Number(prop.max)
    const hasDefault = prop.default !== undefined && prop.default !== null && String(prop.default).trim() !== ''
    let value: number | string = ''
    if (hasDefault) {
      value = Number(prop.default)
      if (!Number.isFinite(value) || value < min || value > max)
        value = ''
    }
    return {
      name,
      kind: 'number',
      label,
      options: [],
      defaultValue: value,
      min: Number.isFinite(min) ? min : undefined,
      max: Number.isFinite(max) ? max : undefined,
    }
  }
  if (type === 'string' || type === '') {
    return {
      name,
      kind: 'text',
      label,
      options: [],
      defaultValue: String(prop.default ?? '').trim(),
    }
  }
  return null
}

/** 按参数表出控件。skipExtra 用来去掉画布已经单独画过的字段（比例、时长等）。 */
export function canvasDynamicFields(detail: DetailLike, keys: string[], skipExtra: readonly string[] = []): CanvasImageField[] {
  const properties = propertiesOf(detail, keys)
  if (!properties)
    return []
  const skip = new Set([...SKIP, ...skipExtra])
  const fields: CanvasImageField[] = []
  for (const [name, prop] of Object.entries(properties)) {
    const property = name === 'size' && keys === IMAGE_KEYS ? imageSizeProperty(prop ?? {}) : prop
    const field = buildField(name, property ?? {}, skip)
    if (field)
      fields.push(field)
  }
  fields.sort((a, b) => {
    const ia = FIELD_ORDER.indexOf(a.name)
    const ib = FIELD_ORDER.indexOf(b.name)
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib)
  })
  return fields
}

export function canvasImageSpec(detail: DetailLike, panorama = false): CanvasImageSpec {
  // n 是接口一次出几张。画布用底栏「生成数量」拆成多次任务，每次只向网关要 1 张。
  let fields = canvasDynamicFields(detail, IMAGE_KEYS, ['n'])
  if (panorama) {
    fields = fields.filter(field => field.name === 'size' || field.name === 'quality')
    const size = fields.find(field => field.name === 'size')
    if (size) {
      size.options = size.options.filter(isPanoramaSizeText)
      if (size.sizeSpec)
        size.sizeSpec = { ...size.sizeSpec, allow_auto: false }
      if (size.kind === 'select' && !size.options.length)
        fields = fields.filter(field => field !== size)
      else if (!isPanoramaSizeText(String(size.defaultValue)))
        size.defaultValue = size.options[0] || ''
    }
  }
  return { declared: fields.length > 0, fields }
}

export function canvasFieldParams(fields: CanvasImageField[], values: Record<string, string | boolean | number>) {
  const params: Record<string, string | boolean | number> = {}
  for (const field of fields) {
    const value = values[field.name]
    if (value === undefined || value === '' || (field.kind === 'select' && !field.options.includes(String(value))))
      continue
    if (field.sizeSpec && !field.options.includes(String(value)) && !validCustomSize(String(value), field.sizeSpec))
      continue
    if (field.kind === 'number') {
      const n = Number(value)
      if (Number.isFinite(n))
        params[field.name] = n
    }
    else {
      params[field.name] = value
    }
  }
  return params
}

export function canvasAudioFields(detail: DetailLike) {
  return canvasDynamicFields(detail, AUDIO_KEYS)
}

import { isPanoramaRatio, PANORAMA_SIZE } from '~/utils/canvas-node-kinds'
import { normalizePriceImageTier } from './model-price'

/**
 * 画布图片参数卡：按模型详情 params.image.properties 出控件。
 * 跟模型广场一样，提示词、参考图、流式和返回格式不进参数区。
 * 详情没有可用字段时 declared 为 false，检查器继续用原来的画质 / 清晰度 / 比例。
 */

export type CanvasImageFieldKind = 'select' | 'boolean' | 'text' | 'number'

export interface CanvasImageField {
  name: string
  kind: CanvasImageFieldKind
  /** 中文文案键，交给 t() */
  label: string
  options: string[]
  defaultValue: string | boolean | number
  min?: number
  max?: number
}

export interface CanvasImageSpec {
  declared: boolean
  fields: CanvasImageField[]
}

export interface CanvasParamEnum {
  values: string[]
  defaultValue: string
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

/** 没给枚举时的常用尺寸，和模型广场 playground 同一套，另加模型允许的 2048 */
const SIZE_PRESETS = ['1024x1024', '1536x1024', '1024x1536', '2048x2048']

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
}

function sizeCap(description?: string) {
  const hits = [...String(description || '').matchAll(/(\d+)\s*[xX×*]\s*(\d+)/g)]
  if (!hits.length)
    return 0
  return hits.reduce((cap, item) => Math.max(cap, Number(item[1]), Number(item[2])), 0)
}

function normalizeSize(value: string) {
  return value.trim().replace(/\s+/g, '').replace(/[X×*]/g, 'x')
}

/** 参数表没给尺寸枚举时，按说明里的像素上限筛出可选档。没写上限就只用广场那三档。 */
function sizePresetOptions(prop: ParamProp) {
  const cap = sizeCap(prop.description)
  const options = SIZE_PRESETS.filter((item) => {
    if (!cap)
      return item !== '2048x2048'
    const [w = 0, h = 0] = item.split('x').map(Number)
    return w <= cap && h <= cap
  })
  const fallback = normalizeSize(String(prop.default ?? ''))
  if (/^\d+x\d+$/.test(fallback) && !options.some(item => item.toLowerCase() === fallback.toLowerCase()))
    options.unshift(fallback)
  return options.length ? options : ['1024x1024']
}

function sizeBounds(description?: string) {
  const hits = [...String(description || '').matchAll(/(\d+)\s*[xX×*]\s*(\d+)/g)]
  if (hits.length < 2)
    return null
  const boxes = hits.map(item => ({ w: Number(item[1]), h: Number(item[2]) }))
  const areas = boxes.map(item => item.w * item.h)
  const edges = boxes.flatMap(item => [item.w, item.h])
  return {
    maxEdge: Math.max(...edges),
    minArea: Math.min(...areas),
    maxArea: Math.max(...areas),
  }
}

function isPanoramaSizeText(size: string) {
  const [w = 0, h = 0] = normalizeSize(size).split('x').map(Number)
  return isPanoramaRatio(w, h)
}

/** 说明里的像素范围是否装得下这个 2:1 尺寸。只有一处举例时不算范围，不凭空补尺寸。 */
function panoramaSizeFits(size: string, prop: ParamProp) {
  if (!isPanoramaSizeText(size))
    return false
  const bounds = sizeBounds(prop.description)
  if (!bounds)
    return false
  const [w = 0, h = 0] = normalizeSize(size).split('x').map(Number)
  const area = w * h
  return w <= bounds.maxEdge && h <= bounds.maxEdge && area >= bounds.minArea && area <= bounds.maxArea
}

/**
 * 全景可用尺寸。有枚举就只留里面的 2:1；没有枚举时，像素范围装得下才用 2048x1024。
 * 都没有就返回空，调用方不要再写死一个尺寸。
 */
export function canvasPanoramaSizes(detail: DetailLike): string[] {
  const prop = propertiesOf(detail, IMAGE_KEYS)?.size
  if (!prop)
    return []
  const listed = enumStrings(prop)
  if (listed.length) {
    return listed
      .map(normalizeSize)
      .filter(isPanoramaSizeText)
      .sort((a, b) => {
        const area = (size: string) => size.split('x').map(Number).reduce((w, h) => w * h, 1)
        return area(b) - area(a)
      })
  }
  return panoramaSizeFits(PANORAMA_SIZE, prop) ? [PANORAMA_SIZE] : []
}

function sizePresetDefault(options: string[], prop: ParamProp) {
  const raw = normalizeSize(String(prop.default ?? ''))
  const hit = options.find(item => item.toLowerCase() === raw.toLowerCase())
  if (hit)
    return hit
  const squares = options.filter((item) => {
    const [w = 0, h = 0] = item.split('x').map(Number)
    return w > 0 && w === h
  })
  return squares.sort((a, b) => Number(b.split('x')[0]) - Number(a.split('x')[0]))[0] || options[0] || '1024x1024'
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

function buildField(name: string, prop: ParamProp, skip: Set<string>): CanvasImageField | null {
  if (skip.has(name))
    return null
  const type = String(prop.type || '').toLowerCase()
  if (type === 'object' || type === 'array')
    return null
  const options = enumStrings(prop)
  const label = fieldLabel(name, prop)
  if (options.length) {
    const raw = String(prop.default ?? '').trim()
    const hit = options.find(item => item.toLowerCase() === raw.toLowerCase())
    return {
      name,
      kind: 'select',
      label,
      options,
      defaultValue: hit || options[0] || '',
    }
  }
  if (type === 'boolean') {
    return {
      name,
      kind: 'boolean',
      label,
      options: [],
      defaultValue: prop.default === true,
    }
  }
  if (type === 'integer' || type === 'number') {
    const min = Number(prop.min)
    const max = Number(prop.max)
    const hasDefault = prop.default !== undefined && prop.default !== null && String(prop.default).trim() !== ''
    let value: number | string = ''
    if (hasDefault) {
      value = Number(prop.default)
      if (!Number.isFinite(value))
        value = Number.isFinite(min) ? min : 0
      if (Number.isFinite(min) && value < min)
        value = min
      if (Number.isFinite(max) && value > max)
        value = max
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
  if (name === 'size') {
    const presets = sizePresetOptions(prop)
    return {
      name,
      kind: 'select',
      label,
      options: presets,
      defaultValue: sizePresetDefault(presets, prop),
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
    const field = buildField(name, prop ?? {}, skip)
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

export function canvasImageSpec(detail: DetailLike): CanvasImageSpec {
  // n 是接口一次出几张。画布用底栏「生成数量」拆成多次任务，每次只向网关要 1 张。
  const fields = canvasDynamicFields(detail, IMAGE_KEYS, ['n'])
  return { declared: fields.length > 0, fields }
}

/** 音频等参数表里的字符串枚举。没有这个字段时返回 null。 */
export function canvasParamEnum(detail: DetailLike, group: 'audio', name: string): CanvasParamEnum | null {
  const properties = propertiesOf(detail, group === 'audio' ? AUDIO_KEYS : IMAGE_KEYS)
  const prop = properties?.[name]
  const values = enumStrings(prop)
  if (!values.length)
    return null
  const raw = String(prop?.default ?? '').trim()
  const hit = values.find(item => item.toLowerCase() === raw.toLowerCase())
  return { values, defaultValue: hit || values[0] || '' }
}

/**
 * 图片节点的画幅。比例和清晰度拆开：比例决定形状，清晰度决定像素总量。
 * 模型给了 size 才启用；没给就继续用检查器原来的比例 / 画质。
 */
export const IMAGE_FRAME_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9'] as const
const CLARITY_ORDER = ['1K', '2K', '4K'] as const
const CLARITY_AREA: Record<(typeof CLARITY_ORDER)[number], number> = {
  '1K': 1024 * 1024,
  '2K': 2048 * 2048,
  '4K': 4096 * 4096,
}

export interface CanvasImageFrame {
  active: boolean
  ratios: string[]
  ratioDefault: string
  clarities: string[]
  claritiesFor?: (ratio: string) => string[]
  clarityDefault: string
  sizeFor: (ratio: string, clarity: string) => string
}

const EMPTY_IMAGE_FRAME: CanvasImageFrame = {
  active: false,
  ratios: [],
  ratioDefault: '16:9',
  clarities: [],
  clarityDefault: '',
  sizeFor: () => '',
}

function areaBounds(description?: string) {
  const hits = [...String(description || '').matchAll(/(\d+)\s*[xX×*]\s*(\d+)/g)]
  if (!hits.length)
    return { minArea: 512 * 512, maxArea: 2048 * 2048 }
  const areas = hits.map(item => Number(item[1]) * Number(item[2])).filter(area => area > 0)
  if (!areas.length)
    return { minArea: 512 * 512, maxArea: 2048 * 2048 }
  if (areas.length === 1)
    return { minArea: Math.min(512 * 512, areas[0]!), maxArea: areas[0]! }
  return { minArea: Math.min(...areas), maxArea: Math.max(...areas) }
}

function ratioParts(ratio: string) {
  const matched = ratio.trim().match(/^(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)$/)
  if (!matched)
    return null
  const w = Number(matched[1])
  const h = Number(matched[2])
  if (!w || !h)
    return null
  return { w, h }
}

function nearestFrameRatio(width: number, height: number) {
  if (!width || !height)
    return ''
  const target = width / height
  let best = ''
  let bestGap = 0.03
  for (const item of IMAGE_FRAME_RATIOS) {
    const parts = ratioParts(item)
    if (!parts)
      continue
    const gap = Math.abs(parts.w / parts.h - target) / (parts.w / parts.h)
    if (gap < bestGap) {
      best = item
      bestGap = gap
    }
  }
  return best
}

function sizeArea(size: string) {
  const [w = 0, h = 0] = normalizeSize(size).split('x').map(Number)
  return w > 0 && h > 0 ? w * h : 0
}

function pixelsForRatio(ratio: string, area: number, bounds: { minArea: number, maxArea: number }, step = 8) {
  const parts = ratioParts(ratio)
  if (!parts)
    return ''
  const target = Math.min(bounds.maxArea, Math.max(bounds.minArea, area))
  const rw = parts.w / parts.h
  let w = Math.sqrt(target * rw)
  let h = Math.sqrt(target / rw)
  w = Math.max(64, Math.round(w / step) * step)
  h = Math.max(64, Math.round(h / step) * step)
  if (w * h > bounds.maxArea) {
    const scale = Math.sqrt(bounds.maxArea / (w * h))
    w = Math.max(64, Math.floor((w * scale) / step) * step)
    h = Math.max(64, Math.floor((h * scale) / step) * step)
  }
  return `${w}x${h}`
}

export function canvasImageFrame(detail: DetailLike): CanvasImageFrame {
  const prop = propertiesOf(detail, IMAGE_KEYS)?.size
  if (!prop)
    return EMPTY_IMAGE_FRAME
  const listed = enumStrings(prop).map(normalizeSize).filter(size => /^\d+x\d+$/.test(size))
  if (listed.length) {
    const byRatio = new Map<string, string[]>()
    for (const size of listed) {
      const [w = 0, h = 0] = size.split('x').map(Number)
      const ratio = nearestFrameRatio(w, h)
      if (!ratio)
        continue
      const group = byRatio.get(ratio) || []
      group.push(size)
      byRatio.set(ratio, group)
    }
    const ratios = [
      ...IMAGE_FRAME_RATIOS.filter(item => byRatio.has(item)),
      ...[...byRatio.keys()].filter(item => !IMAGE_FRAME_RATIOS.includes(item as typeof IMAGE_FRAME_RATIOS[number])),
    ]
    if (!ratios.length)
      return EMPTY_IMAGE_FRAME
    const multi = [...byRatio.values()].some(group => group.length > 1)
    // 3840×2160 属于 4K，512×512 属于 0.5K。按实际计费档过滤每个比例的可选项。
    const tiers = (sizes: string[]) => multi
      ? ['0.5K', ...CLARITY_ORDER].filter(item => sizes.some(size => normalizePriceImageTier(size) === item))
      : []
    const clarities = tiers(listed)
    const sizeFor = (ratio: string, clarity: string) => {
      const group = byRatio.get(ratio) || []
      if (!group.length)
        return ''
      if (group.length === 1)
        return group[0] || ''
      const exact = group.find(size => normalizePriceImageTier(size) === clarity)
      if (exact)
        return exact
      const target = CLARITY_AREA[clarity as keyof typeof CLARITY_AREA] || CLARITY_AREA['2K']
      return [...group].sort((a, b) => Math.abs(sizeArea(a) - target) - Math.abs(sizeArea(b) - target))[0] || ''
    }
    return {
      active: true,
      ratios,
      ratioDefault: ratios.includes('16:9') ? '16:9' : (ratios[0] || '16:9'),
      clarities: [...clarities],
      claritiesFor: ratio => tiers(byRatio.get(ratio) || []),
      clarityDefault: clarities.includes('2K') ? '2K' : (clarities[0] || ''),
      sizeFor,
    }
  }
  const bounds = areaBounds(prop.description)
  const step = detail?.model?.startsWith('gpt-image-2.5-') ? 16 : 8
  const clarities = CLARITY_ORDER.filter(item => CLARITY_AREA[item] >= bounds.minArea * 0.98 && CLARITY_AREA[item] <= bounds.maxArea * 1.02)
  const usable = clarities.length ? [...clarities] : ['1K']
  const ratios = IMAGE_FRAME_RATIOS.filter(item => pixelsForRatio(item, CLARITY_AREA['1K'], bounds) !== '')
  if (!ratios.length)
    return EMPTY_IMAGE_FRAME
  const sizeFor = (ratio: string, clarity: string) => {
    const tier = (usable as string[]).includes(clarity) ? clarity : (usable.includes('2K') ? '2K' : usable[0] || '1K')
    return pixelsForRatio(ratio, CLARITY_AREA[tier as keyof typeof CLARITY_AREA] || CLARITY_AREA['1K'], bounds, step)
  }
  return {
    active: true,
    ratios: [...ratios],
    ratioDefault: '16:9',
    clarities: usable,
    clarityDefault: usable.includes('2K') ? '2K' : (usable[0] || '1K'),
    sizeFor,
  }
}

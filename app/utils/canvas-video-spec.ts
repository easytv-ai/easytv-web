/**
 * 画布视频参数卡：按模型详情 params.video.properties 出选项。
 * 不从描述文本猜档位，未声明的规格不展示。
 * 比例 / 分辨率 / 时长 / 有声 / 改写 / 水印 / 种子由参数卡固定画；
 * 其余标量字段走 canvasVideoExtraFields，和图片参数同一套控件。
 */
import { canvasDynamicFields, type CanvasImageField } from './canvas-image-spec'

export type CanvasVideoAudio = 'show' | 'hide' | 'unknown'

export interface CanvasVideoSpec {
  ratios: string[]
  ratioDefault: string
  ratiosDeclared: boolean
  resolutions: string[]
  resolutionDefault: string
  resolutionsDeclared: boolean
  /** 正秒数档，不含智能时长 -1 */
  durations: number[]
  /** -1 表示智能时长 */
  durationDefault: number
  smartDuration: boolean
  durationsDeclared: boolean
  /** unknown：详情未到，暂不显示；hide：参数表没声明，不显示也不提交 */
  audio: CanvasVideoAudio
  audioDefault: boolean
  promptExtendDeclared: boolean
  promptExtendDefault: boolean
  watermarkDeclared: boolean
  watermarkDefault: boolean
  seedDeclared: boolean
  seedMin: number
  seedMax: number
}

const VIDEO_KEYS = ['video', 'videos', 'video_generation', 'text_to_video', 'image_to_video']

type ParamProp = {
  description?: string
  type?: string
  enum?: unknown[]
  default?: unknown
  min?: unknown
  max?: unknown
}

type DetailLike = {
  durations?: number[] | null
  default_resolution?: string
  resolutions?: string[] | null
  params?: Record<string, { properties?: Record<string, unknown> }>
} | null | undefined

function videoProperties(detail: DetailLike): Record<string, ParamProp> | null {
  const params = detail?.params
  if (!params)
    return null
  for (const key of VIDEO_KEYS) {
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

/** 可选档以详情里的后台配置为准，保留网关要求的大小写。未配置时沿用网关枚举。 */
export function videoResolutionOptions(configured: string[] | null | undefined, declared: string[]): string[] {
  const allowed = enumStrings({ enum: configured ?? [] })
  if (!allowed.length)
    return declared
  return allowed.map(value => declared.find(item => item.toLowerCase() === value.toLowerCase()) || value)
}

function defaultIn(options: string[], raw: unknown): string {
  const wanted = String(raw ?? '').trim().toLowerCase()
  return options.find(item => item.toLowerCase() === wanted) || options[0] || ''
}

/** 与时长下拉框顺序一致，支持智能时长时它就是第一项。 */
export function videoDurationValues(spec: CanvasVideoSpec): string[] {
  const values = spec.durations.map(n => `${n}s`)
  if (spec.smartDuration)
    values.unshift('auto')
  return values
}

/** 每个规格独立匹配，保留新模型声明的大小写，缺少该规格时返回空值。 */
export function resolveCanvasVideoSelection(spec: CanvasVideoSpec, current: { ratio: string, resolution: string, duration: string }) {
  return {
    ratio: defaultIn(spec.ratios, current.ratio),
    resolution: defaultIn(spec.resolutions, current.resolution),
    duration: defaultIn(videoDurationValues(spec), current.duration),
  }
}

export function durationOptions(prop: ParamProp | undefined): { values: number[], smart: boolean } {
  const values: number[] = []
  let smart = false
  if (Array.isArray(prop?.enum) && prop.enum.length) {
    const seen = new Set<number>()
    for (const item of prop.enum) {
      const n = typeof item === 'number' ? item : Number(String(item ?? '').trim())
      if (!Number.isInteger(n) || seen.has(n))
        continue
      if (n === -1) {
        smart = true
        continue
      }
      if (n > 0) {
        seen.add(n)
        values.push(n)
      }
    }
    values.sort((a, b) => a - b)
    return { values, smart }
  }
  const min = Number(prop?.min)
  const max = Number(prop?.max)
  smart = Number(prop?.default) === -1
  if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min && max - min <= 30) {
    for (let n = Math.ceil(min); n <= Math.floor(max); n++)
      values.push(n)
  }
  const seconds = Number(prop?.default)
  if (!values.length && Number.isInteger(seconds) && seconds > 0)
    values.push(seconds)
  return { values, smart }
}

function defaultBool(prop: ParamProp | undefined, fallback: boolean): boolean {
  return typeof prop?.default === 'boolean' ? prop.default : fallback
}

function finiteBound(raw: unknown, fallback: number): number {
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

export function canvasVideoSpec(detail: DetailLike): CanvasVideoSpec {
  const properties = videoProperties(detail)
  const ratioProp = properties?.aspect_ratio || properties?.ratio
  const ratios = enumStrings(ratioProp)
  if (!ratios.length && typeof ratioProp?.default === 'string' && ratioProp.default.trim())
    ratios.push(ratioProp.default.trim())
  const resolutions = videoResolutionOptions(detail?.resolutions, enumStrings(properties?.resolution))
  const resolutionDefault = detail?.default_resolution || properties?.resolution?.default
  if (!resolutions.length && typeof resolutionDefault === 'string' && resolutionDefault.trim())
    resolutions.push(resolutionDefault.trim())
  const duration = durationOptions(properties?.duration)
  const durations = detail?.durations?.length ? detail.durations.filter(n => n > 0) : duration.values
  const ratiosDeclared = ratios.length > 0
  const resolutionsDeclared = resolutions.length > 0
  const durationsDeclared = durations.length > 0 || duration.smart
  const durationDefaultRaw = Number(properties?.duration?.default)
  let durationDefault = durations[0] ?? (duration.smart ? -1 : 0)
  if (durationDefaultRaw === -1 && duration.smart)
    durationDefault = -1
  else if (durations.includes(durationDefaultRaw))
    durationDefault = durationDefaultRaw

  const audioProp = properties?.generate_audio || properties?.audio
  const audio: CanvasVideoAudio = !properties ? 'unknown' : audioProp ? 'show' : 'hide'
  const seedProp = properties?.seed
  const seedDeclared = Boolean(seedProp && (seedProp.type === 'integer' || seedProp.type === 'number' || seedProp.min != null || seedProp.max != null))

  return {
    ratios,
    ratioDefault: defaultIn(ratios, ratioProp?.default),
    ratiosDeclared,
    resolutions,
    resolutionDefault: defaultIn(resolutions, resolutionDefault),
    resolutionsDeclared,
    durations,
    durationDefault,
    smartDuration: duration.smart,
    durationsDeclared,
    audio,
    audioDefault: defaultBool(audioProp, true),
    promptExtendDeclared: Boolean(properties && 'prompt_extend' in properties),
    promptExtendDefault: defaultBool(properties?.prompt_extend, true),
    watermarkDeclared: Boolean(properties && 'watermark' in properties),
    watermarkDefault: defaultBool(properties?.watermark, false),
    seedDeclared,
    seedMin: finiteBound(seedProp?.min, -1),
    seedMax: finiteBound(seedProp?.max, 2147483647),
  }
}

/** 参数卡已经单独画过的字段，不再进动态行。mode 是画布的生成模式，不能跟参数表的 mode 抢。 */
const VIDEO_HANDLED = [
  'aspect_ratio',
  'ratio',
  'resolution',
  'duration',
  'generate_audio',
  'audio',
  'prompt_extend',
  'watermark',
  'seed',
  'mode',
  'prompt',
  'input_references',
]

export function canvasVideoExtraFields(detail: DetailLike): CanvasImageField[] {
  return canvasDynamicFields(detail, VIDEO_KEYS, VIDEO_HANDLED)
}

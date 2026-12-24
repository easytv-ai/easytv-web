/**
 * 画布参考素材能力：按模型详情 params 的 input_references 判断首帧、尾帧、参考图、参考视频、参考音频。
 * 口径和模型广场 Playground 的素材槽一致：role / type 都声明时取交集。
 * 详情没给素材表时不下结论（known=false），避免把还没加载完的模型全部打叉。
 * 图片模型没有素材表时，用 image_input：none 不收参考图，url / edits 只收参考图。
 * 图片参数里的 images / image 数组若写了 maxItems / max_length，或描述里写了张数（1-3 images、1-3张、up to 14 images、最多 14 张），参考图按这个数封顶。
 */

export type CanvasRefRole = 'first_frame' | 'last_frame' | 'reference_image' | 'reference_video' | 'reference_audio'

export interface CanvasRefSupport {
  known: boolean
  roles: Set<CanvasRefRole>
  /** 各槽最多几份。视频看 media_constraints，图片看 images 数组；都没写时为空，不猜上限。 */
  maxCount: Partial<Record<CanvasRefRole, number>>
}

const ROLE_TYPE: Record<CanvasRefRole, string> = {
  first_frame: 'image',
  last_frame: 'image',
  reference_image: 'image',
  reference_video: 'video',
  reference_audio: 'audio',
}

const DEFAULT_ROLES: CanvasRefRole[] = [
  'first_frame',
  'last_frame',
  'reference_image',
  'reference_video',
  'reference_audio',
]

const VIDEO_KEYS = ['video', 'videos', 'video_generation', 'text_to_video', 'image_to_video']
const IMAGE_KEYS = ['image', 'images', 'image_generation']
const AUDIO_KEYS = ['audio', 'speech', 'tts', 'audio_speech']

type ParamProp = {
  type?: string
  description?: string
  maxItems?: unknown
  max?: unknown
  /** 网关图片数组用 max_length，不写 maxItems。例如 Qwen Image 2.0 的 14 */
  max_length?: unknown
  enum?: unknown[]
  items?: { properties?: Record<string, ParamProp> }
  media_constraints?: Record<string, {
    max_count?: unknown
    excludes?: unknown
    min_duration_seconds?: number
    max_duration_seconds?: number
    max_total_duration_seconds?: number
    max_size_bytes?: number
    min_side_length?: number
    max_side_length?: number
    max_aspect_ratio?: number
  }>
}

type DetailLike = {
  params?: Record<string, { input?: string[], properties?: Record<string, unknown> }>
} | null | undefined

function groupKeys(kind: string): string[] {
  if (kind === 'video' || kind === 'director')
    return VIDEO_KEYS
  if (kind === 'audio')
    return AUDIO_KEYS
  if (kind === 'image')
    return IMAGE_KEYS
  return []
}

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

function enumLower(prop: ParamProp | undefined): string[] {
  if (!Array.isArray(prop?.enum))
    return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of prop.enum) {
    const value = String(item ?? '').trim().toLowerCase()
    if (!value || seen.has(value))
      continue
    seen.add(value)
    out.push(value)
  }
  return out
}

function isRole(value: string): value is CanvasRefRole {
  return value in ROLE_TYPE
}

function rolesForTypes(types: Set<string>): Set<CanvasRefRole> {
  const roles = new Set<CanvasRefRole>()
  for (const role of DEFAULT_ROLES) {
    if (types.has(ROLE_TYPE[role]))
      roles.add(role)
  }
  return roles
}

function typesForRoles(roles: Set<CanvasRefRole>): Set<string> {
  const types = new Set<string>()
  for (const role of roles)
    types.add(ROLE_TYPE[role])
  return types
}

/** 首帧不能一起交的角色。参数表没写 first_frame 的 excludes 时返回 null，调用方不要猜。 */
export function firstFrameExcludedRoles(detail: DetailLike): Set<string> | null {
  const ref = propertiesOf(detail, VIDEO_KEYS)?.input_references
  const rule = ref?.media_constraints?.first_frame
  if (!rule && /cannot be mixed with reference_|不可与\s*reference_/i.test(ref?.description || ''))
    return new Set(['reference_image', 'reference_video', 'reference_audio'])
  if (!rule || !Array.isArray(rule.excludes))
    return null
  const out = new Set<string>()
  for (const item of rule.excludes) {
    const role = String(item ?? '').trim().toLowerCase()
    if (role && role !== 'first_frame')
      out.add(role)
  }
  return out
}

export type ImageSlot = 'first_frame' | 'last_frame' | 'reference_image'

export function imageReferenceRule(detail: DetailLike, role: ImageSlot, kind = 'video') {
  return propertiesOf(detail, groupKeys(kind))?.input_references?.media_constraints?.[role]
}

/** 比较原图长短边，横竖图用相同的规则。缺失的限制或像素不参与判断。 */
export function imageReferenceIssue(rule: ReturnType<typeof imageReferenceRule>, width: number, height: number) {
  if (!rule || !(width > 0 && height > 0))
    return null
  const short = Math.min(width, height)
  const long = Math.max(width, height)
  const min = Number(rule.min_side_length)
  const max = Number(rule.max_side_length)
  const ratio = Number(rule.max_aspect_ratio)
  if (min > 0 && short < min)
    return { key: 'canvas.shared.imageMinSide', params: { width, height, limit: min } }
  if (max > 0 && long > max)
    return { key: 'canvas.shared.imageMaxSide', params: { width, height, limit: max } }
  if (ratio > 0 && long > short * ratio)
    return { key: 'canvas.shared.imageMaxRatio', params: { width, height, limit: ratio } }
  return null
}

export function videoReferenceLimits(detail: DetailLike) {
  const props = propertiesOf(detail, VIDEO_KEYS)
  const rule = props?.input_references?.media_constraints?.reference_video
  const min = Number(rule?.min_duration_seconds) || 0
  const total = Number(rule?.max_total_duration_seconds) || Infinity
  const max = Math.min(Number(rule?.max_duration_seconds) || Infinity, total)
  // 仅当说明明确限制输入加输出时才应用，不能把普通输出上限当作合计上限。
  const combined = props?.duration?.description?.match(/(?:输入视频总时长加输出时长不得超过|total input video duration plus output duration must not exceed)\s*(\d+)/i)
  return { min, max, total, combined: Number(combined?.[1]) || Infinity, maxBytes: Number(rule?.max_size_bytes) || Infinity }
}

/** 普通生成、续写、重拍按用户选择的区间校验，不擅自裁掉参考素材。 */
export function videoReferenceIssue(detail: DetailLike, durations: number[], output: number) {
  if (!durations.length)
    return null
  const support = canvasRefSupport({ kind: 'video', detail })
  if (support.known && !support.roles.has('reference_video'))
    return { key: 'canvas.shared.modelNoVideoInput' }
  const { min, max, total, combined } = videoReferenceLimits(detail)
  const seconds = durations.reduce((sum, value) => sum + (value > 0 ? value : 0), 0)
  if (Number.isFinite(max) && durations.some(d => d > 0 && (d < min || d > max)))
    return { key: 'canvas.shared.referenceDuration', params: { min, max } }
  if (durations.some(d => d > 0 && d < min) || seconds > total + 1e-6 || seconds + Math.max(0, output) > combined + 1e-6 ||
    durations.length > (support.maxCount.reference_video ?? Infinity))
    return { key: 'canvas.shared.referenceClipInvalid' }
  return null
}

function readMaxCount(ref: ParamProp | undefined): Partial<Record<CanvasRefRole, number>> {
  const raw = ref?.media_constraints
  if (!raw || typeof raw !== 'object')
    return {}
  const out: Partial<Record<CanvasRefRole, number>> = {}
  for (const role of DEFAULT_ROLES) {
    const rule = raw[role]
    const max = rule?.max_count
    if (typeof max === 'number' && Number.isInteger(max) && max >= 0)
      out[role] = max
  }
  return out
}

function supportFromProperties(properties: Record<string, ParamProp> | null): CanvasRefSupport | null {
  const ref = properties?.input_references
  if (!ref)
    return null
  const maxCount = readMaxCount(ref)
  const item = ref.items?.properties
  const declaredRoles = enumLower(item?.role).filter(isRole)
  const declaredTypes = enumLower(item?.type)
  if (!declaredRoles.length && !declaredTypes.length)
    return { known: true, roles: new Set(DEFAULT_ROLES), maxCount }

  let roles: Set<CanvasRefRole>
  let types: Set<string>
  if (!declaredRoles.length) {
    types = new Set(declaredTypes)
    roles = rolesForTypes(types)
  }
  else if (!declaredTypes.length) {
    roles = new Set(declaredRoles)
    types = typesForRoles(roles)
  }
  else {
    roles = new Set(declaredRoles)
    types = new Set(declaredTypes)
  }

  const out = new Set<CanvasRefRole>()
  for (const role of roles) {
    if (types.has(ROLE_TYPE[role]))
      out.add(role)
  }
  return { known: true, roles: out, maxCount }
}

function imageFallback(imageInput: string | undefined): CanvasRefSupport | null {
  if (imageInput === 'none')
    return { known: true, roles: new Set(), maxCount: {} }
  if (imageInput === 'url' || imageInput === 'edits')
    return { known: true, roles: new Set(['reference_image']), maxCount: {} }
  return null
}

function positiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

/**
 * 网关把张数写在数组说明里，没有 maxItems。
 * 英文如 "1-3 images"、"up to 14 images"；中文如 "1-3张"、"最多 14 张"。
 */
function imageArrayMax(prop: ParamProp | undefined): number | undefined {
  if (!prop || String(prop.type || '').toLowerCase() !== 'array')
    return undefined
  const direct = positiveInt(prop.maxItems) ?? positiveInt(prop.max) ?? positiveInt(prop.max_length)
  if (direct)
    return direct
  const desc = String(prop.description ?? '')
  const range = desc.match(/(\d+)\s*[-~～–—到至]\s*(\d+)\s*(?:images?\b|张)/i)
  if (range)
    return Number(range[2])
  const upTo = desc.match(/\b(?:up to|at most|maximum of|max)\s+(\d+)\s+images?\b/i)
  if (upTo)
    return Number(upTo[1])
  const zh = desc.match(/(?:最多|不超过|至多)\s*(\d+)\s*张/)
  if (zh)
    return Number(zh[1])
  return undefined
}

function imageRefMaxFromProperties(properties: Record<string, ParamProp> | null): number | undefined {
  if (!properties)
    return undefined
  return imageArrayMax(properties.images) ?? imageArrayMax(properties.image)
}

export function canvasRefSupport(input: {
  kind?: string
  detail?: DetailLike
  imageInput?: string
}): CanvasRefSupport {
  const kind = String(input.kind || '')
  const properties = propertiesOf(input.detail, groupKeys(kind))
  const fromParams = supportFromProperties(properties)
  let support: CanvasRefSupport | null = fromParams
  if (support && (kind === 'video' || kind === 'director')) {
    const inputTypes = input.detail?.params?.video?.input
    if (inputTypes?.length && !inputTypes.includes('video'))
      support.roles.delete('reference_video')
    for (const role of DEFAULT_ROLES) {
      if (support.maxCount[role] === 0)
        support.roles.delete(role)
    }
  }
  // 视频参数已经拉到，但没有素材表：这个模型就是纯文生，不是「还没加载」。
  if (!support && (kind === 'video' || kind === 'director') && properties)
    support = { known: true, roles: new Set(), maxCount: {} }
  if (!support && kind === 'image') {
    support = imageFallback(input.imageInput)
    // 部分模型详情只提供 images 数组规格，没有 image_input。
    if (!support && imageRefMaxFromProperties(properties))
      support = imageFallback('url')
  }
  if (!support)
    return { known: false, roles: new Set(), maxCount: {} }
  if (kind === 'image' && support.known && support.roles.has('reference_image') && support.maxCount.reference_image == null) {
    const max = imageRefMaxFromProperties(properties)
    if (max)
      support = { ...support, maxCount: { ...support.maxCount, reference_image: max } }
  }
  return support
}

export function imageReferenceLimit(support: CanvasRefSupport) {
  return support.known && !support.roles.has('reference_image') ? 0 : support.maxCount.reference_image
}

const IMAGE_REF_ROLES = new Set(['image', 'reference', 'character', 'scene', 'style', 'subject'])

/** 已知不支持的角色从提交里拿掉。mask / voice 不是参考素材槽，保留。 */
export function canvasRefInputAllowed(support: CanvasRefSupport, role: string | undefined): boolean {
  if (!support.known)
    return true
  const name = String(role || '')
  if (name === 'first_frame')
    return support.roles.has('first_frame')
  if (name === 'last_frame')
    return support.roles.has('last_frame')
  if (name === 'reference_video')
    return support.roles.has('reference_video')
  if (name === 'reference_audio')
    return support.roles.has('reference_audio')
  if (IMAGE_REF_ROLES.has(name))
    return support.roles.has('reference_image')
  return true
}

export function filterUnsupportedRefInputs<T extends { role?: string }>(inputs: T[], support: CanvasRefSupport): T[] {
  if (!support.known)
    return inputs
  return inputs.filter(item => canvasRefInputAllowed(support, item.role))
}

/**
 * 画布视频生成方式，按模型素材槽长出来，不是固定菜单。
 * 文生视频始终在。
 * 图生视频：只有首帧、没有尾帧，只吃一张图。
 * 首尾帧：同时有首帧和尾帧，1～2 张图，和参考素材互斥。
 * 图片参考：只有参考图，没有参考视频 / 音频。
 * 全能参考：参考图、视频、音频里至少两类，不能只挂音频。
 * 视频续写：能收参考视频。
 * 口播：能力位 native_audio，不在常规模式条里，能出声才多出一项。
 * 详情还没到时不猜首尾帧和图生视频。
 */
export const CANVAS_VIDEO_MODE_IDS = ['t2v', 'reference', 'imageRef', 'i2v', 'fl2v', 'extend', 'talking'] as const
export type CanvasVideoModeId = (typeof CANVAS_VIDEO_MODE_IDS)[number]

/** 当前模式不在这个模型的列表里时，改成列表里有的。全能参考只剩参考图时改成图片参考。首尾帧没有单独一档时落到图生视频，首帧槽还在。 */
export function canvasActiveVideoMode(current: string, modes: readonly string[]): string {
  if (!modes.length || modes.includes(current))
    return current
  if (current === 'reference' && modes.includes('imageRef'))
    return 'imageRef'
  if (current === 'fl2v' && modes.includes('i2v'))
    return 'i2v'
  return modes.find(id => id === 't2v') ?? modes.find(id => id !== 'talking') ?? modes[0] ?? current
}

export function canvasVideoModes(input: {
  support: CanvasRefSupport
  nativeAudio?: boolean
  videoReference?: boolean
}): CanvasVideoModeId[] {
  const modes: CanvasVideoModeId[] = ['t2v']
  if (!input.support.known) {
    if (input.videoReference)
      modes.push('reference', 'extend')
    if (input.nativeAudio)
      modes.push('talking')
    return modes
  }
  const roles = input.support.roles
  const hasImage = roles.has('reference_image')
  const hasVideo = roles.has('reference_video')
  const hasAudio = roles.has('reference_audio')
  const mixed = [hasImage, hasVideo, hasAudio].filter(Boolean).length
  if (mixed >= 2)
    modes.push('reference')
  else if (hasImage)
    modes.push('imageRef')
  if (roles.has('first_frame') && !roles.has('last_frame'))
    modes.push('i2v')
  if (roles.has('first_frame') && roles.has('last_frame'))
    modes.push('fl2v')
  if (hasVideo)
    modes.push('extend')
  if (input.nativeAudio)
    modes.push('talking')
  return modes
}

/** 从文生视频添加普通图片时，优先用帧槽。图片多于帧槽时优先选能容纳它们的参考模式。 */
function canvasVideoImageMode(support: CanvasRefSupport, count: number): CanvasVideoModeId {
  if (!support.known || count < 1)
    return 't2v'
  const modes = canvasVideoModes({ support })
  const frame = modes.find(id => id === 'i2v' || id === 'fl2v')
  const capacity = frame === 'fl2v' ? 2 : frame ? 1 : 0
  if (frame && count <= capacity)
    return frame
  if (support.roles.has('reference_image') && (support.maxCount.reference_image ?? Infinity) > capacity)
    return modes.includes('imageRef') ? 'imageRef' : 'reference'
  return frame ?? 't2v'
}

/** 只跟随普通图片。手动选的模式、独立尾帧和混合参考不能因移除首图而被重置。 */
export function canvasVideoSelection(input: {
  current: CanvasVideoModeId
  automatic?: string
  modes: readonly CanvasVideoModeId[]
  support: CanvasRefSupport
  media: readonly { key: string, kind: string }[]
}): { mode: CanvasVideoModeId, automatic: boolean } {
  const { current, automatic, modes, support, media } = input
  const base = canvasActiveVideoMode(current, modes) as CanvasVideoModeId
  if (!support.known) {
    const mode = current === 'fl2v' || current === 'i2v' ? current : base
    return { mode, automatic: false }
  }
  if (base !== 't2v' && automatic !== current)
    return { mode: base, automatic: false }
  if (media.some(item => item.key === 'last') && modes.includes('fl2v'))
    return { mode: 'fl2v', automatic: true }
  const count = media.filter(item => item.kind === 'image' && item.key !== 'last').length
  if (media.some(item => item.kind !== 'image')) {
    if (count && modes.includes('reference') && support.roles.has('reference_image'))
      return { mode: 'reference', automatic: false }
    if (!count)
      return { mode: base, automatic: false }
  }
  const mode = canvasVideoImageMode(support, count)
  return { mode, automatic: mode !== 't2v' }
}

const ALWAYS_KEEP = new Set(['mask', 'voice', 'style', 'character', 'scene'])

/** 当前模式真正会提交的素材角色。没列入的模式不裁。首尾帧仍保留 reference，导演台预演控制图走这条。 */
const MODE_MEDIA_ROLES: Partial<Record<CanvasVideoModeId, Set<string>>> = {
  t2v: new Set(),
  i2v: new Set(['first_frame']),
  fl2v: new Set(['first_frame', 'last_frame', 'reference', 'image']),
  imageRef: new Set(['reference', 'image']),
  reference: new Set(['reference', 'image', 'reference_video', 'reference_audio']),
  extend: new Set(['reference', 'image', 'reference_video', 'reference_audio']),
}

function countRole(role: string | undefined): CanvasRefRole | null {
  if (role === 'first_frame' || role === 'last_frame' || role === 'reference_video' || role === 'reference_audio')
    return role
  if (role === 'reference' || role === 'image')
    return 'reference_image'
  return null
}

/** 按当前模式丢掉用不上的素材，再按 max_count 裁掉多出来的。 */
export function filterCanvasModeInputs<T extends { role?: string }>(inputs: T[], mode: string, support: CanvasRefSupport): T[] {
  const allowed = MODE_MEDIA_ROLES[mode as CanvasVideoModeId]
  const kept = inputs.filter((item) => {
    const role = String(item.role || '')
    if (!role || ALWAYS_KEEP.has(role))
      return true
    if (allowed && !allowed.has(role))
      return false
    return canvasRefInputAllowed(support, role)
  })
  const seen = new Map<CanvasRefRole, number>()
  return kept.filter((item) => {
    const role = countRole(item.role)
    if (!role)
      return true
    const max = support.maxCount[role]
    const used = seen.get(role) || 0
    if (max != null && used >= max)
      return false
    seen.set(role, used + 1)
    return true
  })
}

/** 模式条底下的数量说明。没有上限就不写。 */
export function canvasModeLimitText(mode: string, support: CanvasRefSupport): string {
  if (!support.known)
    return ''
  const parts: string[] = []
  const image = support.maxCount.reference_image
  const video = support.maxCount.reference_video
  const audio = support.maxCount.reference_audio
  const wantsImage = mode === 'reference' || mode === 'imageRef' || (mode === 'extend' && support.roles.has('reference_image'))
  const wantsVideo = mode === 'reference' || mode === 'extend'
  const wantsAudio = (mode === 'reference' || mode === 'extend') && support.roles.has('reference_audio')
  if (wantsImage && image != null)
    parts.push(`参考图最多 ${image} 张`)
  if (wantsVideo && video != null && support.roles.has('reference_video'))
    parts.push(`参考视频最多 ${video} 段`)
  if (wantsAudio && audio != null)
    parts.push(`参考音频最多 ${audio} 段`)
  return parts.join('，')
}

/**
 * 缩略图该不该打叉。index 是同类素材里的序号，从 0 起。
 * 返回空字符串表示这个模式下能用。
 */
export function canvasThumbIssue(input: {
  mode: string
  kind: 'image' | 'video' | 'audio'
  key?: string
  index: number
  support: CanvasRefSupport
}): string {
  if (!input.support.known)
    return ''
  const key = String(input.key || '')
  if (key === 'voice' || key === 'style' || key === 'cast' || key === 'set')
    return ''
  const { kind, index, support } = input
  // 未传 key 时是在上传、资产选择和连线前校验，按添加后的目标模式计算容量。
  const mode = !key && input.mode === 't2v' && kind === 'image' ? canvasVideoImageMode(support, index + 1) : input.mode
  const over = (role: CanvasRefRole, noun: string) => {
    const max = support.maxCount[role]
    if (max != null && index >= max)
      return `${noun}最多 ${max} 个`
    return ''
  }
  if (mode === 't2v') {
    if (kind === 'image')
      return 'canvas.workspace.modelNoRefImage'
    return kind === 'video' ? '文生视频不收参考视频' : '文生视频不收参考音频'
  }
  if (mode === 'i2v') {
    if (kind === 'image') {
      if (!support.roles.has('first_frame'))
        return '当前模型不支持首帧'
      if (index > 0)
        return '图生视频只吃一张图'
      return ''
    }
    return kind === 'video' ? '图生视频不收参考视频' : '图生视频不收参考音频'
  }
  if (mode === 'fl2v') {
    if (kind === 'video')
      return '首尾帧不收参考视频'
    if (kind === 'audio')
      return '首尾帧不收参考音频'
    if (kind === 'image' && index >= 2)
      return '首尾帧最多 2 张图'
    if (key === 'last' && !support.roles.has('last_frame'))
      return '当前模型不支持尾帧'
    if ((key === 'first' || index === 0) && !support.roles.has('first_frame'))
      return '当前模型不支持首帧'
    return ''
  }
  if (mode === 'imageRef') {
    if (kind === 'video')
      return '图片参考不收参考视频'
    if (kind === 'audio')
      return '图片参考不收参考音频'
    if (!support.roles.has('reference_image'))
      return '当前模型不支持参考图'
    return over('reference_image', '参考图')
  }
  const role: CanvasRefRole = kind === 'video' ? 'reference_video' : kind === 'audio' ? 'reference_audio' : 'reference_image'
  const noun = kind === 'video' ? '参考视频' : kind === 'audio' ? '参考音频' : '参考图'
  if (!support.roles.has(role))
    return `当前模型不支持${noun}`
  return over(role, noun)
}

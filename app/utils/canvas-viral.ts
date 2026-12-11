import type { BatchItemRequest, GenerationModel, TaskInput } from '~/types/creative'
import { modelAbilities } from '~/utils/canvas-talking'

/** 参考视频能力位（API.md 23.1 model_price.abilities）：视频模型能接收 reference_video 素材 */
export const VIDEO_REFERENCE_ABILITY = 'video_reference'

/** 爆款复刻把原片当 reference_video 提交，不吃参考视频的模型到了网关才会被拒，所以只列这类模型 */
export function hasVideoReference(model?: { abilities?: string[] | string | null } | null) {
  return modelAbilities(model).includes(VIDEO_REFERENCE_ABILITY)
}

/** 爆款复刻逐镜出片在批次里的层名，刷新后靠它把还在跑的批次接回节点 */
export const VIRAL_BATCH_LAYER = 'viral_shot'

export type ViralShotBatch = {
  nodeId: string
  prompt: string
  params: Record<string, unknown>
  /** 这一镜自己的素材。不传就用整批共用的 inputs */
  inputs?: TaskInput[]
}

const VIRAL_GATEWAY_ROLE: Record<string, string> = {
  image: 'first_frame',
  first_frame: 'first_frame',
  last_frame: 'last_frame',
  reference: 'reference_image',
  reference_image: 'reference_image',
  character: 'reference_image',
  scene: 'reference_image',
  style: 'reference_image',
  subject: 'reference_image',
  reference_video: 'reference_video',
  reference_audio: 'reference_audio',
  voice: 'reference_audio',
}

/** 后一镜要挂上一镜末帧。模型写了首帧互斥时，把不能一起交的参考素材拿掉。没写互斥则原样留下。 */
export function viralInputsForChain(inputs: TaskInput[], excluded: Set<string> | null | undefined): TaskInput[] {
  if (!excluded?.size)
    return inputs
  return inputs.filter((item) => {
    const role = item.role || ''
    return !excluded.has(VIRAL_GATEWAY_ROLE[role] || role)
  })
}

/** 逐镜复刻的批次：第一镜只带静态参考，后面每一镜等上一镜的末帧当首帧 */
export function viralShotBatchItems(model: string, shots: ViralShotBatch[], inputs: TaskInput[]): BatchItemRequest[] {
  return shots.map((shot, index) => ({
    node_id: shot.nodeId,
    layer: VIRAL_BATCH_LAYER,
    type: 'video' as const,
    model,
    prompt: shot.prompt,
    params: shot.params,
    inputs: shot.inputs ?? inputs,
    depends: index === 0
      ? []
      : [{ node_id: shots[index - 1]!.nodeId, role: 'first_frame', from: 'last_frame' }],
  }))
}

/** 爆款复刻可选的模型：视频、已定价、能吃参考视频 */
export function viralModels(list: GenerationModel[] | null | undefined): GenerationModel[] {
  return (list || []).filter(item => item.type === 'video' && item.priced && hasVideoReference(item))
}

/**
 * 默认模型：上次复刻用过的 → 运营配的成片默认视频模型（GET /app/config growth.compose_video_model）→ 清单第一个。
 * 每一级都要在可选清单里才算数；都不在时返回 null，由调用方提示「暂无支持参考视频的模型」。
 */
export function pickViralModel(
  list: GenerationModel[] | null | undefined,
  prefs: { remembered?: string | null, configModel?: string | null } = {},
): GenerationModel | null {
  const usable = viralModels(list)
  if (!usable.length)
    return null
  for (const want of [prefs.remembered, prefs.configModel]) {
    const name = String(want || '').trim()
    if (!name)
      continue
    const hit = usable.find(item => item.model === name)
    if (hit)
      return hit
  }
  return usable[0] ?? null
}

const FREE_MIN = 3
const FREE_MAX = 15

/**
 * 复刻时长：原片多长就出多长。模型声明了档位就落到最接近原片时长的档（相等距离取更长的），
 * 没声明档位时四舍五入并夹在 3~15 秒；原片时长读不到时取最短档 / 5 秒。
 */
export function viralDuration(sourceSeconds: number, allowedDurations?: number[] | null): number {
  const tiers = (allowedDurations || []).filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
  const src = Number.isFinite(sourceSeconds) && sourceSeconds > 0 ? sourceSeconds : 0
  if (!tiers.length) {
    if (!src)
      return 5
    return Math.min(FREE_MAX, Math.max(FREE_MIN, Math.round(src)))
  }
  if (!src)
    return tiers[0]!
  let best = tiers[0]!
  for (const tier of tiers) {
    const gap = Math.abs(tier - src)
    const bestGap = Math.abs(best - src)
    if (gap < bestGap || (gap === bestGap && tier > best))
      best = tier
  }
  return best
}

const RATIO_CANDIDATES = ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9', '9:21'] as const

/** 详情接口没给比例枚举时的兜底选项 */
export const VIRAL_RATIO_CANDIDATES: readonly string[] = RATIO_CANDIDATES

/**
 * 悬浮条参数选项：从模型详情（GET /generation/models/detail，API.md 28）的
 * params.video.properties 取 aspect_ratio / resolution 枚举与 duration 区间，
 * 详情没给的结构字段（durations / resolutions）回落到 GET /generation/models 列表行。
 * 空数组 = 该项没有可选档，悬浮条只留「自动」。
 */
export function viralParamOptions(
  detail: { params?: Record<string, { properties?: Record<string, unknown> }> } | null,
  model?: { durations?: number[] | null, resolutions?: string[] | null } | null,
): {
  ratios: string[]
  resolutions: string[]
  durations: number[]
  /** 比例来自该模型参数表，不是常用比例兜底 */
  ratiosDeclared: boolean
  resolutionsDeclared: boolean
  /** 参数表 default。清晰度不传时网关用的就是它 */
  resolutionDefault: string
  ratioDefault: string
  /** 参数表里有 generate_audio / audio 才显示有声开关 */
  audio: boolean
} {
  const groups = videoParamGroups(detail)
  const enumOf = (key: string): string[] => {
    for (const props of groups) {
      const list = (props[key] as { enum?: unknown } | undefined)?.enum
      if (!Array.isArray(list))
        continue
      const values = list.map(item => String(item || '').trim()).filter(Boolean)
      if (values.length)
        return values
    }
    return []
  }
  const declaredRatios = uniqueStrings([...enumOf('aspect_ratio'), ...enumOf('ratio')])
  const declaredResolutions = enumOf('resolution')
  let durations = (model?.durations || []).map(n => Number(n) || 0).filter(n => n > 0)
  if (!durations.length) {
    for (const props of groups) {
      const spec = props.duration as { enum?: unknown, min?: unknown, max?: unknown } | undefined
      if (!spec)
        continue
      const enumList = Array.isArray(spec.enum)
        ? spec.enum.map(n => Number(n) || 0).filter(n => n > 0)
        : []
      if (enumList.length) {
        durations = enumList
        break
      }
      const min = Number(spec.min) || 0
      const max = Number(spec.max) || 0
      // 连续区间只在跨度合理时展开成逐秒档位，否则视为不限（只有自动）
      if (min > 0 && max >= min && max - min <= 20) {
        durations = Array.from({ length: max - min + 1 }, (_, i) => min + i)
        break
      }
    }
  }
  const audio = groups.some(props => 'generate_audio' in props || 'audio' in props)
  const resolutions = declaredResolutions.length
    ? declaredResolutions
    : (model?.resolutions || []).map(item => String(item || '').trim().toUpperCase()).filter(Boolean)
  const ratios = declaredRatios.length ? declaredRatios : [...VIRAL_RATIO_CANDIDATES]
  return {
    ratios,
    resolutions,
    durations,
    ratiosDeclared: declaredRatios.length > 0,
    resolutionsDeclared: declaredResolutions.length > 0,
    /** 参数表 default。清晰度不传时网关用的就是它，报价和提交都要带上 */
    resolutionDefault: matchViralOption(propDefault(groups, ['resolution']), resolutions),
    ratioDefault: matchViralOption(propDefault(groups, ['aspect_ratio', 'ratio']), ratios),
    audio,
  }
}

function propDefault(groups: Record<string, unknown>[], keys: string[]): string {
  for (const props of groups) {
    for (const key of keys) {
      const value = (props[key] as { default?: unknown } | undefined)?.default
      const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
      if (text)
        return text
    }
  }
  return ''
}

/** 大小写不同也算同一档，返回枚举里的原文 */
export function matchViralOption(want: string | null | undefined, options: readonly string[]): string {
  const key = String(want || '').trim().toLowerCase()
  if (!key)
    return ''
  return options.find(item => item.trim().toLowerCase() === key) || ''
}

/**
 * 复刻实际提交的清晰度。手选优先，否则用参数表默认（wan3.0 是 1080P），
 * 再退回清单里的 720P。都没有才留空，由网关自己取默认。
 */
export function viralEffectiveResolution(
  pick: string | null | undefined,
  options: { resolutions?: readonly string[] | null, resolutionDefault?: string | null },
  listed?: readonly string[] | null,
): string {
  const declared = options.resolutions || []
  const fromPick = matchViralOption(pick, declared.length ? declared : (listed || []))
  if (fromPick)
    return fromPick
  const fromDefault = matchViralOption(options.resolutionDefault, declared)
  if (fromDefault)
    return fromDefault
  if (listed?.length)
    return viralResolution(listed)
  if (declared.length)
    return viralResolution(declared)
  return ''
}

/**
 * 复刻实际提交的画幅。手选优先，否则按原片对上枚举；对不上再用参数表默认。
 * 模型没声明比例时，沿用按原片算出来的比例。
 */
export function viralEffectiveRatio(
  pick: string | null | undefined,
  source: string,
  options: { ratios?: readonly string[] | null, ratioDefault?: string | null, ratiosDeclared?: boolean },
): string {
  const ratios = options.ratios || []
  const fromPick = matchViralOption(pick, ratios)
  if (fromPick)
    return fromPick
  const fromSource = matchViralOption(source, ratios)
  if (fromSource)
    return fromSource
  if (!options.ratiosDeclared)
    return source || '16:9'
  return matchViralOption(options.ratioDefault, ratios) || ratios[0] || source || '16:9'
}

/** 手选时长覆盖每一镜；没选或选了模型不收的档，就按原片落到允许的档 */
export function viralShotSeconds(sourceSeconds: number, pick: number, durations?: number[] | null): number {
  const chosen = Number(pick) || 0
  const tiers = durations || []
  if (chosen > 0 && (!tiers.length || tiers.includes(chosen)))
    return chosen
  return viralDuration(sourceSeconds, tiers)
}

/** 视频参数可能写在 video / text_to_video，也可能写在别的分类；ratio 和 aspect_ratio 都要认 */
function videoParamGroups(
  detail: { params?: Record<string, { properties?: Record<string, unknown> }> } | null,
): Record<string, unknown>[] {
  const params = detail?.params
  if (!params)
    return []
  const preferred = ['video', 'text_to_video', 'image_to_video']
  const groups: Record<string, unknown>[] = []
  for (const key of preferred) {
    const properties = params[key]?.properties
    if (properties)
      groups.push(properties)
  }
  for (const [key, group] of Object.entries(params)) {
    if (preferred.includes(key) || !group?.properties)
      continue
    groups.push(group.properties)
  }
  return groups
}

function uniqueStrings(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const key = item.toLowerCase()
    if (!item || seen.has(key))
      continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/** 复刻比例：按原片像素尺寸落到最接近的常用比例；尺寸读不到时横屏 16:9 */
export function viralRatio(width: number, height: number): string {
  const w = Number(width) || 0
  const h = Number(height) || 0
  if (w <= 0 || h <= 0)
    return '16:9'
  const target = w / h
  let best: string = RATIO_CANDIDATES[0]
  let bestGap = Number.POSITIVE_INFINITY
  for (const item of RATIO_CANDIDATES) {
    const [a, b] = item.split(':').map(Number) as [number, number]
    const gap = Math.abs(a / b - target)
    if (gap < bestGap) {
      bestGap = gap
      best = item
    }
  }
  return best
}

/** 清晰度用短边就近标成 720p / 1080p。尺寸读不到就留空 */
export function viralClarity(width: number, height: number): string {
  const short = Math.min(Number(width) || 0, Number(height) || 0)
  if (short >= 2160)
    return '4K'
  if (short >= 1440)
    return '2K'
  if (short >= 1080)
    return '1080p'
  if (short >= 720)
    return '720p'
  if (short >= 480)
    return '480p'
  return short > 0 ? `${Math.round(short)}p` : ''
}

/**
 * 复刻用的分辨率：模型声明了档位就优先 720P → 1080P → 清单第一个；没声明返回空串（不传，由网关取默认）。
 */
export function viralResolution(allowed?: readonly string[] | null): string {
  const list = (allowed || []).map(item => String(item || '').trim().toUpperCase()).filter(Boolean)
  if (!list.length)
    return ''
  for (const want of ['720P', '1080P']) {
    if (list.includes(want))
      return want
  }
  return list[0]!
}

/**
 * 原片结构文本（反推出来的 Timestamped prompts）裁到提示词能装下的长度：
 * 去掉标题行，按整行截断，避免把某一段切成半句。
 */
export function trimViralStructure(text: string, maxChars = 1600): string {
  const lines = String(text || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !/^_?timestamped prompts_?$/i.test(line))
  const out: string[] = []
  let used = 0
  for (const line of lines) {
    const cost = line.length + (out.length ? 1 : 0)
    if (used + cost > maxChars)
      break
    out.push(line)
    used += cost
  }
  return out.join('\n')
}

/**
 * 复刻提示词：有原片结构时逐段照搬景别、运镜与节奏，主体与场景换成参考素材；
 * 没有结构（反推不可用或失败）时退回到一句话的整体描述。中文界面出中文，其它语言出英文。
 */
export function buildViralPrompt(opts: {
  locale?: string
  structure?: string
  refCount: number
  durationSec: number
}): string {
  const zh = (opts.locale || 'zh').toLowerCase().startsWith('zh')
  const structure = trimViralStructure(opts.structure || '')
  const refs = Math.max(0, Math.floor(opts.refCount) || 0)
  const seconds = Math.max(1, Math.round(opts.durationSec) || 0)
  if (zh) {
    const refLine = refs > 0
      ? `主体、场景与道具按提供的 ${refs} 个参考素材替换`
      : '主体、场景与道具可以重新设计，但要保持同样的节奏与镜头语言'
    const tail = `${refLine}；保持画面连贯、风格统一，总时长约 ${seconds} 秒；不要出现原片里的文字、水印和品牌标识。`
    if (!structure)
      return `参考这条爆款视频的分镜结构、节奏与运镜，复刻一支同结构的新视频：逐镜对应原片的景别与镜头运动，${tail}`
    return `按下面的分镜结构复刻一支同结构的新视频：逐段对应原片的景别、运镜与节奏，${tail}\n\n原片分镜结构：\n${structure}`
  }
  const refLine = refs > 0
    ? `replace the subjects, setting and props with the ${refs} provided reference asset(s)`
    : 'the subjects, setting and props may be redesigned while keeping the same pacing and camera language'
  const tail = `${refLine}; keep the footage coherent and the style consistent, about ${seconds} seconds in total; do not reproduce any text, watermark or brand mark from the original.`
  if (!structure)
    return `Recreate a new video that follows the shot structure, pacing and camera moves of this viral video: match each shot's framing and camera motion, ${tail}`
  return `Recreate a new video that follows the shot structure below: match each segment's framing, camera motion and pacing, ${tail}\n\nOriginal shot structure:\n${structure}`
}

const ZH_FREE_LINE = '主体、场景与道具可以重新设计，但要保持同样的节奏与镜头语言'
const EN_FREE_LINE = 'the subjects, setting and props may be redesigned while keeping the same pacing and camera language'

/** 参考素材角色。原片也是 reference_video，计数时要单独排除 */
const VIRAL_REF_ROLES = new Set(['reference', 'reference_video', 'reference_audio'])

function rewriteViralLine(text: string, pattern: RegExp, freeLine: string, line: string) {
  if (!pattern.test(text) && !text.includes(freeLine))
    return text
  pattern.lastIndex = 0
  return text.replace(pattern, line).replaceAll(freeLine, line)
}

/**
 * 提示词里「N 个参考素材」应对的数量：reference / reference_video / reference_audio，去掉原片。
 * 旧复刻节点没记下原片资产时，有 reference_video 就减一条。
 */
export function viralExtraRefCount(
  inputs: Array<{ asset_id?: number, role?: string }>,
  sourceAssetId?: number,
): number {
  const refs = inputs.filter(item => VIRAL_REF_ROLES.has(String(item.role || '')))
  const source = Number(sourceAssetId) || 0
  if (source > 0)
    return refs.filter(item => item.asset_id !== source).length
  return refs.some(item => item.role === 'reference_video') ? Math.max(0, refs.length - 1) : refs.length
}

/**
 * 复刻提示词里那句参考素材数量，按当次 inputs 重写。
 * 不是复刻提示词（两句模板都不在）就原样返回，避免改到用户自己写的提示词。
 */
export function syncViralPromptRefs(prompt: string, refCount: number): string {
  const text = String(prompt || '')
  const refs = Math.max(0, Math.floor(Number(refCount)) || 0)
  const zhLine = refs > 0
    ? `主体、场景与道具按提供的 ${refs} 个参考素材替换`
    : ZH_FREE_LINE
  const enLine = refs > 0
    ? `replace the subjects, setting and props with the ${refs} provided reference asset(s)`
    : EN_FREE_LINE
  return rewriteViralLine(
    rewriteViralLine(text, /主体、场景与道具按提供的 \d+ 个参考素材替换/g, ZH_FREE_LINE, zhLine),
    /replace the subjects, setting and props with the \d+ provided reference asset\(s\)/g,
    EN_FREE_LINE,
    enLine,
  )
}

export type ViralCarryRef = { assetId?: number, url: string, name?: string }

/**
 * 第一次提交用到的参考素材，挂到复刻节点上：连线的再连一条边，上传的放进 refItems。
 * 原片不重复挂；同一个资产连线和上传都有时只留连线。
 */
export function viralCarryRefs(input: {
  sourceAssetId: number
  connected: Array<{ id: string, assetId?: number }>
  uploaded: ViralCarryRef[]
  usedAssetIds: Iterable<number>
}): { refItems: ViralCarryRef[], linkIds: string[] } {
  const used = new Set(input.usedAssetIds)
  const source = Number(input.sourceAssetId) || 0
  const linkIds: string[] = []
  const linkedAssets = new Set<number>()
  const seenNodes = new Set<string>()
  for (const item of input.connected) {
    const id = String(item.id || '')
    const assetId = Number(item.assetId) || 0
    if (!id || seenNodes.has(id) || !(assetId > 0) || assetId === source || !used.has(assetId))
      continue
    seenNodes.add(id)
    linkedAssets.add(assetId)
    linkIds.push(id)
  }
  const refItems: ViralCarryRef[] = []
  const seenAssets = new Set<number>()
  for (const item of input.uploaded) {
    const assetId = Number(item.assetId) || 0
    const url = String(item.url || '').trim()
    if (!(assetId > 0) || !url || assetId === source || !used.has(assetId) || linkedAssets.has(assetId) || seenAssets.has(assetId))
      continue
    seenAssets.add(assetId)
    refItems.push({
      assetId,
      url,
      name: item.name ? String(item.name).trim() : undefined,
    })
  }
  return { refItems, linkIds }
}

/** 一次拉片最多拆这么多镜，再多的截掉，避免一次提交太多视频任务 */
export const VIRAL_SHOT_MAX = 8

export type ViralEntityKind = 'role' | 'scene' | 'element'

export type ViralShot = {
  start: number
  end: number
  /** 拿去生成的这一镜。有替换时是改写后的画面 */
  text: string
  /** 原片这一镜。没有替换，或模型没分开写时为空 */
  source?: string
  style?: string
  size?: string
  angle?: string
  move?: string
  light?: string
  sound?: string
}

export type ViralEntity = {
  id: string
  kind: ViralEntityKind
  name: string
  note: string
  assetId?: number
  url?: string
  assetName?: string
}

/** 挂在原片节点上的拉片结果。替换素材和额外要求也写在这里，随画布保存 */
export type ViralPlan = {
  sourceAssetId: number
  duration: number
  width: number
  height: number
  shots: ViralShot[]
  entities: ViralEntity[]
  extra: string
}

export type ViralFrameHint = {
  index: number
  timeSec: number
  startSec: number
  endSec: number
}

/**
 * 拉片指令：看图模型按关键帧拆镜头，并标出可替换的角色、场景、元素。
 * 只要 JSON，解析失败时再退回时间轴列表。
 */
export function viralAnalysisInstruction(locale: string | undefined, frames: ViralFrameHint[], durationSec: number, direction = '') {
  const lines = frames.map(frame => `图${frame.index}：约 ${frame.timeSec.toFixed(1)}s（建议覆盖 ${frame.startSec}-${frame.endSec}s）`)
  const seconds = Math.max(0, Math.round(durationSec * 10) / 10)
  const zh = (locale || 'zh').toLowerCase().startsWith('zh')
  const body = [
    '你在做爆款视频拉片。下面按时间顺序给出同一段视频的关键帧。',
    `视频总时长约 ${seconds} 秒。`,
    '关键帧：',
    ...lines,
    `把整段拆成不超过 ${VIRAL_SHOT_MAX} 个连续镜头，并标出可以换成用户自己素材的角色、场景和元素。`,
    '只输出一个 JSON 对象，不要 Markdown、不要前言。格式：',
    '{"shots":[{"start":0,"end":3,"text":"原片这一镜的主体、动作、景别、运镜、场景和光线","rewrite":"","style":"","size":"","angle":"","move":"","light":"","sound":""}],"roles":[{"name":"角色名","note":"外观"}],"scenes":[{"name":"场景名","note":"环境"}],"elements":[{"name":"道具名","note":"外观"}]}',
    'shots 的 start/end 是秒，首尾相接并覆盖整段。text 写原片这一镜，要具体，写清主体、动作、景别、运镜、场景和光线。',
    'style 画面风格，size 景别，angle 机位，move 运镜，light 光线，sound 人声或环境音。只填这一帧里看得到的，看不清就留空字符串。不要编焦距、帧率，也不要补没出现的镜头。',
    'roles / scenes / elements 只写画面里真正出现、适合替换的对象，没有就给空数组。名字短，不要重复。',
  ]
  const brief = direction.trim()
  if (brief) {
    body.push(`用户已经确认：${brief}`)
    body.push('text 保持原片。rewrite 写成替换之后的这一镜，运镜、景别、光线、时长和声音仍对齐原片，不要先反问。')
  }
  else {
    body.push('没有替换要求时 rewrite 留空。')
  }
  if (!zh)
    body.push('Write name and text values in English. Keep the JSON keys unchanged.')
  else if ((locale || '').toLowerCase() === 'zh-tw')
    body.push('name 和 text 用繁体中文。')
  else
    body.push('name 和 text 用简体中文。')
  return body.join('\n')
}

function readRecordList(raw: unknown, keys: string[]) {
  if (!raw || typeof raw !== 'object')
    return []
  const record = raw as Record<string, unknown>
  for (const key of keys) {
    if (Array.isArray(record[key]))
      return record[key] as unknown[]
  }
  return []
}

function readEntity(item: unknown): { name: string, note: string } | null {
  if (typeof item === 'string') {
    const name = item.trim()
    return name ? { name: name.slice(0, 40), note: '' } : null
  }
  if (!item || typeof item !== 'object')
    return null
  const row = item as Record<string, unknown>
  const name = String(row.name ?? row.title ?? row['名称'] ?? '').trim()
  const note = String(row.note ?? row.description ?? row.desc ?? row['说明'] ?? '').trim()
  if (!name)
    return null
  return { name: name.slice(0, 40), note: note.slice(0, 80) }
}

function clipField(value: unknown, max: number) {
  const text = String(value ?? '').trim()
  return text ? text.slice(0, max) : ''
}

function readShot(item: unknown, fallbackDuration: number): ViralShot | null {
  if (!item || typeof item !== 'object')
    return null
  const row = item as Record<string, unknown>
  const start = Number(row.start ?? row['开始'])
  let end = Number(row.end ?? row['结束'])
  const original = clipField(row.text ?? row.prompt ?? row.description ?? row['内容'], 400)
  const rewrite = clipField(row.rewrite ?? row['改写'], 400)
  const text = rewrite || original
  if (!Number.isFinite(start) || start < 0 || !text)
    return null
  if (!Number.isFinite(end) || end <= start)
    end = start + (fallbackDuration > 0 ? Math.min(4, Math.max(1, fallbackDuration - start)) : 3)
  const shot: ViralShot = {
    start: Math.round(start * 10) / 10,
    end: Math.round(end * 10) / 10,
    text,
  }
  if (rewrite && original && original !== rewrite)
    shot.source = original
  const fields: Array<[keyof ViralShot, unknown]> = [
    ['style', row.style ?? row['画面风格']],
    ['size', row.size ?? row.shotSize ?? row['景别']],
    ['angle', row.angle ?? row['机位']],
    ['move', row.move ?? row['运镜']],
    ['light', row.light ?? row['光线']],
    ['sound', row.sound ?? row['声音']],
  ]
  for (const [key, value] of fields) {
    const field = clipField(value, 80)
    if (field)
      shot[key] = field as never
  }
  return shot
}

function parseTimestampedShots(text: string): ViralShot[] {
  const shots: ViralShot[] = []
  for (const line of text.split('\n')) {
    const matched = line.trim().match(/^[-*]?\s*(\d+(?:\.\d+)?)\s*[-~～到至]\s*(\d+(?:\.\d+)?)\s*s?\s*[：:]\s*(.+)$/i)
    if (!matched)
      continue
    const start = Number(matched[1])
    const end = Number(matched[2])
    const body = matched[3]?.trim() || ''
    if (!body || !(end > start))
      continue
    shots.push({ start, end, text: body.slice(0, 400) })
  }
  return shots
}

function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = fenced?.[1] || text
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start)
    return null
  try {
    return JSON.parse(body.slice(start, end + 1))
  }
  catch {
    return null
  }
}

function clampShots(shots: ViralShot[], durationSec: number) {
  const duration = Number(durationSec) > 0 ? durationSec : 0
  const next = shots
    .map((shot) => {
      let start = shot.start
      let end = shot.end
      if (duration > 0) {
        start = Math.min(start, duration)
        end = Math.min(Math.max(end, start), duration)
      }
      if (!(end > start) || !shot.text.trim())
        return null
      return { ...shot, start, end, text: shot.text.trim() }
    })
    .filter((shot): shot is ViralShot => Boolean(shot))
    .sort((a, b) => a.start - b.start)
  return next.slice(0, VIRAL_SHOT_MAX)
}

function readEntities(raw: unknown, kind: ViralEntityKind, keys: string[], taken: Set<string>) {
  const entities: ViralEntity[] = []
  readRecordList(raw, keys).forEach((item) => {
    const parsed = readEntity(item)
    if (!parsed)
      return
    const key = `${kind}:${parsed.name}`
    if (taken.has(key))
      return
    taken.add(key)
    entities.push({
      id: `${kind}-${entities.length + 1}`,
      kind,
      name: parsed.name,
      note: parsed.note,
    })
  })
  return entities
}

/**
 * 从拉片文本里取出分镜和可替换对象。
 * 优先 JSON；模型若仍按时间轴列表输出，就只得到分镜。都没有时返回 null。
 */
export function parseViralBreakdown(text: string, durationSec = 0): { shots: ViralShot[], entities: ViralEntity[] } | null {
  const raw = String(text || '').trim()
  if (!raw)
    return null
  const json = extractJsonObject(raw)
  const fromJson = json ? readRecordList(json, ['shots', 'shot', '镜头']).map(item => readShot(item, durationSec)).filter((shot): shot is ViralShot => Boolean(shot)) : []
  const shots = clampShots(fromJson.length ? fromJson : parseTimestampedShots(raw), durationSec)
  if (!shots.length)
    return null
  const taken = new Set<string>()
  const entities = json
    ? [
        ...readEntities(json, 'role', ['roles', 'role', '角色'], taken),
        ...readEntities(json, 'scene', ['scenes', 'scene', '场景'], taken),
        ...readEntities(json, 'element', ['elements', 'element', 'props', '元素', '道具'], taken),
      ]
    : []
  return { shots, entities }
}

const KIND_LABEL_ZH: Record<ViralEntityKind, string> = { role: '角色', scene: '场景', element: '元素' }
const KIND_LABEL_EN: Record<ViralEntityKind, string> = { role: 'character', scene: 'setting', element: 'prop' }

/** 已经指定了替换素材的对象，顺序要和视频任务里的参考图一致 */
export function viralMappedEntities(entities: ViralEntity[]) {
  return entities.filter(item => Number(item.assetId) > 0)
}

/**
 * 单镜提示词。替换素材按「参考图1、参考图2」写明，调用方按同一顺序放进 inputs。
 */
export function buildViralShotPrompt(opts: {
  locale?: string
  shot: ViralShot
  entities: ViralEntity[]
  extra?: string
  /** 这一镜的首帧是上一镜的末帧 */
  continues?: boolean
  /** 模型不允许首帧和参考图一起交，提示词里不再点名参考图 */
  frameOnly?: boolean
}): string {
  const zh = (opts.locale || 'zh').toLowerCase().startsWith('zh')
  const shot = opts.shot
  const mapped = opts.frameOnly ? [] : viralMappedEntities(opts.entities)
  const extra = String(opts.extra || '').trim()
  if (zh) {
    const refs = opts.frameOnly
      ? '人物、场景和道具沿用上一镜末帧，不要中途换人。'
      : mapped.length
        ? mapped.map((item, index) => `参考图${index + 1}替换${KIND_LABEL_ZH[item.kind]}「${item.name}」`).join('，') + '。'
        : '主体、场景与道具可以重新设计，但要保持同样的节奏与镜头语言。'
    const lines = [
      `复刻原片 ${shot.start}-${shot.end}s 这一镜，景别、运镜和节奏与原片一致。`,
      refs,
    ]
    if (extra)
      lines.push(`额外要求：${extra}`)
    if (opts.continues)
      lines.push('从上一镜的最后一帧接上，动作和场景保持连续。')
    lines.push(`镜头内容：${shot.text}`, '不要出现原片里的文字、水印和品牌标识。')
    return lines.join('\n')
  }
  const refs = opts.frameOnly
    ? 'Keep the people, setting and props from the previous shot\'s last frame. Do not swap them midway.'
    : mapped.length
      ? mapped.map((item, index) => `reference image ${index + 1} replaces the ${KIND_LABEL_EN[item.kind]} "${item.name}"`).join('; ') + '.'
      : 'The subjects, setting and props may be redesigned while keeping the same pacing and camera language.'
  const lines = [
    `Recreate the ${shot.start}-${shot.end}s shot from the original. Match its framing, camera move and pacing.`,
    refs,
  ]
  if (extra)
    lines.push(`Extra direction: ${extra}`)
  if (opts.continues)
    lines.push('Continue from the last frame of the previous shot. Keep the action and the setting continuous.')
  lines.push(`Shot: ${shot.text}`, 'Do not reproduce any text, watermark or brand mark from the original.')
  return lines.join('\n')
}

/** 对话里展示、也写进片段节点的那条生成提示词。只拼拉片已经给出的句子，不补画面 */
export function viralGenerationPrompt(opts: {
  shots: ViralShot[]
  extra?: string
  duration?: number
  ratio?: string
  clarity?: string
}) {
  const body = opts.shots.map(shot => shot.text.trim()).filter(Boolean).join(' ')
  const extra = String(opts.extra || '').trim()
  const spec = [
    opts.duration ? `时长：${opts.duration}s` : '',
    opts.ratio ? `画幅 ${opts.ratio}` : '',
    opts.clarity ? `清晰度 ${opts.clarity}` : '',
  ].filter(Boolean).join('，')
  return [body, extra && !body.includes(extra) ? extra : '', spec].filter(Boolean).join('，').slice(0, 2000)
}

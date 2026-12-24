import type { BatchItemRequest, GenerationModel, TaskInput } from '~/types/creative'
import { modelAbilities } from '~/utils/canvas-talking'
import { durationOptions, videoResolutionOptions } from '~/utils/canvas-video-spec'
import type { videoReferenceLimits } from '~/utils/canvas-reference-support'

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
  waitOnly?: boolean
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

/** 空 role 只等待上游成功，不把上游视频作为素材。换图时每镜独立使用已确认的参考图。 */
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
      : shot.waitOnly
        ? [{ node_id: shots[index - 1]!.nodeId, role: '' }]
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
  detail: { durations?: number[] | null, default_resolution?: string, resolutions?: string[] | null, params?: Record<string, { properties?: Record<string, unknown> }> } | null,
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
  const declaredResolutions = videoResolutionOptions(detail?.resolutions, enumOf('resolution'))
  const listedDurations = (model?.durations || []).map(Number).filter(n => n > 0)
  const declared = groups.map(props => durationOptions(props.duration as Parameters<typeof durationOptions>[0]).values).find(list => list.length)
  const durations = detail?.durations?.length ? detail.durations : declared || listedDurations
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
    resolutionDefault: matchViralOption(detail?.default_resolution || propDefault(groups, ['resolution']), resolutions),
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
  if (declared.length)
    return matchViralOption(viralResolution(declared), declared)
  return viralResolution(listed)
}

type ReferenceLimits = ReturnType<typeof videoReferenceLimits>

/** 首页估价和画布分镜共用相同的分段上限、输出档位和参考片段。 */
export function viralSegmentLimit(durations: number[], limits: ReferenceLimits, useSource: boolean) {
  const maxOutput = durations.length ? Math.max(...durations) : FREE_MAX
  return useSource ? Math.min(maxOutput, limits.max, limits.combined / 2) : maxOutput
}

export function viralSegmentTiming(duration: number, shot: ViralShot, durations: number[], limits: ReferenceLimits, video: boolean) {
  const span = shot.end - shot.start
  const allowed = video && Number.isFinite(limits.combined)
    ? durations.filter(n => n + Math.min(span, limits.max) <= limits.combined)
    : durations
  const seconds = viralShotSeconds(span, 0, allowed.length ? allowed : durations)
  return { seconds, window: video ? viralReferenceWindow(duration, shot, seconds, limits) : null }
}

/** 参考素材时长与输出时长是两套限制。整片超限才裁，短镜头向相邻画面扩展到最低时长。 */
export function viralReferenceWindow(duration: number, shot: Pick<ViralShot, 'start' | 'end'>, output: number, limits: ReturnType<typeof videoReferenceLimits>) {
  const max = Math.min(limits.max, limits.combined - output)
  if (!(duration > 0) || duration < limits.min || max < limits.min || max <= 0)
    return null
  if (duration <= max)
    return { start: 0, end: duration, trim: false }
  // 为重编码后的音视频帧边界留余量，成品还会复测。
  const margin = Math.min(0.1, (max - limits.min) / 2)
  const span = Math.min(max - margin, Math.max(limits.min + margin, shot.end - shot.start))
  const start = Math.max(0, Math.min(shot.start, duration - span))
  return { start, end: start + span, trim: true }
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

/** 分镜数量与生成任务数量独立。过长的分析不静默截掉结尾。 */
export const VIRAL_SHOT_MAX = 32

export type ViralEntityKind = 'role' | 'scene' | 'element'

export type ViralShot = {
  /** 未指定时沿用全片素材；空数组表示此镜不替换。 */
  entityIds?: string[]
  dialogue?: string
  start: number
  end: number
  /** 拿去生成的这一镜。有替换时是改写后的画面 */
  text: string
  edited?: boolean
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
  target?: string
  kind: ViralEntityKind
  width?: number
  height?: number
  name: string
  note: string
  assetId?: number
  url?: string
  assetName?: string
}

/** 挂在原片节点上的拉片结果。替换素材和额外要求也写在这里，随画布保存 */
export type ViralPlan = {
  autoMerge?: boolean
  transcriptId?: string
  accents?: number[]
  rhythmJobId?: number
  /** 离开画布后再次确认生成，可接回同一批仍在裁剪的参考片段。 */
  trimJob?: { id: number, key: string }
  outputModel?: string
  outputRatio?: string
  outputClarity?: string
  useSourceVideo?: boolean
  sourceKey?: string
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
  const groupSize = Math.max(1, Math.ceil(frames.length / 4))
  const lines = frames.map((frame, i) => {
    const image = Math.floor(i / groupSize) + 1
    const cell = groupSize > 1 && (image - 1) * groupSize + 1 < frames.length ? `第${i % groupSize + 1}格` : ''
    return `图${image}${cell}：约 ${frame.timeSec.toFixed(1)}s（建议覆盖 ${frame.startSec}-${frame.endSec}s）`
  })
  const seconds = Math.max(0, Math.round(durationSec * 10) / 10)
  const zh = (locale || 'zh').toLowerCase().startsWith('zh')
  const body = [
    '你在做爆款视频拉片。下面按时间顺序给出同一段视频的关键帧。',
    `视频总时长约 ${seconds} 秒。`,
    '按图片顺序和格内编号从左到右、从上到下阅读。忽略拼图编号、间隔与空白格。采样时间不等于真实剪辑点。',
    '关键帧：',
    ...lines,
    `把整段拆成不超过 ${VIRAL_SHOT_MAX} 个连续镜头，并标出可以换成用户自己素材的角色、场景和元素。`,
    '只输出一个 JSON 对象，不要 Markdown、不要前言。格式：',
    '{"shots":[{"start":0,"end":3,"text":"原片这一镜的主体、动作、景别、运镜、场景和光线","rewrite":"","style":"","size":"","angle":"","move":"","light":"","sound":""}],"roles":[{"name":"角色名","note":"外观"}],"scenes":[{"name":"场景名","note":"环境"}],"elements":[{"name":"道具名","note":"外观"}]}',
    'shots 的 start/end 是秒，首尾相接并覆盖整段。text 写原片这一镜，要具体，写清主体、动作、景别、运镜、场景和光线。',
    'style 画面风格，size 景别，angle 机位，move 运镜，light 光线。只填画面中有依据的内容，没有音轨，sound 留空。不要编焦距、帧率，也不要补没出现的镜头。',
    'roles / scenes / elements 只写画面里真正出现、适合替换的对象，没有就给空数组。名字短，不要重复。',
  ]
  const brief = direction.trim()
  if (brief) {
    body.push(`用户已经确认：${brief}`)
    body.push('只有用户明确指定替换对象和目标时才填写 rewrite，不能擅自把主角改成用户本人。只要求沿用节奏、运镜时 rewrite 留空。text 保持原片，主体名称和 roles 一致。')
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
  const object = body.slice(start, end + 1)
  try {
    return JSON.parse(object)
  }
  catch {
    // 部分模型用中文引号包住键值，或在数组末项后多写逗号。跳过正常字符串，保留其中的对白。
    const normalized = object.replace(/"(?:\\.|[^"\\])*"|“([^“”]*)”|,(?=\s*[}\]])/g,
      (token, quoted) => token === ',' ? '' : quoted === undefined ? token : JSON.stringify(quoted))
    try {
      return JSON.parse(normalized)
    }
    catch {
      return null
    }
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
  return next.length <= VIRAL_SHOT_MAX ? next : []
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

export function viralShotEntities(entities: ViralEntity[], shot: ViralShot) {
  const ids = shot.entityIds
  return viralMappedEntities(entities).filter(item => !ids || ids.includes(item.id))
}

/** 引用编号按每镜实际提交的图片顺序计算，编辑后改变绑定也要同步。 */
function syncShotReferences(shot: ViralShot, before: ViralEntity[], after: ViralEntity[]) {
  if (!shot.edited)
    return shot
  const text = shot.text.replace(/参考图(\d+)(?:中的)?|reference image (\d+)/gi, (raw, zh, en) => {
    const old = before[Number(zh || en) - 1]
    if (!old)
      return raw
    const index = after.findIndex(item => item.id === old.id)
    if (index < 0)
      return zh && raw.endsWith('中的') ? '' : old.name
    return raw.replace(/\d+/, String(index + 1))
  })
  return { ...shot, text }
}

export function viralChangeEntities(plan: ViralPlan, entities: ViralEntity[]): ViralPlan {
  const shots = plan.shots.map(shot => syncShotReferences(shot, viralShotEntities(plan.entities, shot), viralShotEntities(entities, shot)))
  return { ...plan, entities, shots }
}

export function viralBindShot(plan: ViralPlan, index: number, entityIds?: string[]): ViralPlan {
  const shots = plan.shots.map((shot, i) => {
    if (i !== index)
      return shot
    const next = { ...shot, entityIds }
    return syncShotReferences(next, viralShotEntities(plan.entities, shot), viralShotEntities(plan.entities, next))
  })
  return { ...plan, shots }
}

function reviewShot(shot: ViralShot, mapped: ViralEntity[], zh: boolean) {
  if (shot.edited || !mapped.length)
    return shot
  const replacements = mapped.map((entity, index) => {
    const label = entity.target?.trim()
    const target = zh
      ? `参考图${index + 1}中的${label || (entity.kind === 'role' ? '主体' : KIND_LABEL_ZH[entity.kind])}`
      : `the ${label || KIND_LABEL_EN[entity.kind]} in reference image ${index + 1}`
    return { name: entity.name, target }
  }).filter(item => item.name).sort((a, b) => b.name.length - a.name.length)
  if (!replacements.length)
    return shot
  const names = new RegExp(replacements.map(item => item.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')
  const original = shot.source && replacements.some(item => shot.source!.includes(item.name)) ? shot.source : shot.text
  const text = original.replace(names, name => replacements.find(item => item.name === name)!.target)
  return { ...shot, source: shot.source || shot.text, text }
}

export function viralReviewShots(plan: ViralPlan, locale = 'zh') {
  return plan.shots.map(shot => reviewShot(shot, viralShotEntities(plan.entities, shot), locale.startsWith('zh')))
}

export function viralUseSource(plan: ViralPlan) {
  return plan.useSourceVideo ?? !viralMappedEntities(plan.entities).length
}

/** 素材绑定不同的镜头分开提交，避免另一镜的角色或商品被带进来。 */
export function viralSegments(shots: ViralShot[], limit: number, locale = 'zh'): ViralShot[] {
  if (!Number.isFinite(limit) || limit <= 0)
    return []
  const groups: ViralShot[][] = []
  for (const shot of shots) {
    const span = shot.end - shot.start
    const count = Math.ceil(span / limit - 1e-8)
    if (!Number.isFinite(count) || count < 1 || count > VIRAL_SHOT_MAX)
      return []
    for (let i = 0; i < count; i++) {
      const start = i === 0 ? shot.start : Math.round((shot.start + span * i / count) * 1000) / 1000
      const end = i === count - 1 ? shot.end : Math.round((shot.start + span * (i + 1) / count) * 1000) / 1000
      const group = groups.at(-1)
      // 一个长镜头可能拆成多次生成，口播仅在首段提示一次。
      const line = i === 0 && shot.dialogue?.trim()
      const text = line ? shot.text + (locale.startsWith('zh') ? '\n口播：' : '\nSpeech: ') + line : shot.text
      const part = { ...shot, start, end, text }
      if (group && JSON.stringify(group[0]!.entityIds) === JSON.stringify(shot.entityIds) && end - group[0]!.start <= limit + 1e-6 && Math.abs(group.at(-1)!.end - start) < 0.05)
        group.push(part)
      else
        groups.push([part])
    }
  }
  return groups.map((group) => {
    const start = group[0]!.start
    const end = group.at(-1)!.end
    const time = (n: number) => Math.round((n - start) * 100) / 100
    const text = group.length === 1 ? group[0]!.text : group.map(s => `[${time(s.start)}–${time(s.end)}s] ${s.text}`).join('\n')
    return { start, end, text, ...(group[0]!.entityIds ? { entityIds: group[0]!.entityIds } : {}) }
  })
}

export type ViralPicture = { assetId: number, url: string, assetName: string }

/** 先按指令中点名的对象匹配，再按类别预填。未识别的图片也在面板上保留。 */
export function viralAttachPictures(plan: ViralPlan, pictures: ViralPicture[], note: string): ViralPlan {
  const entities = [...plan.entities]
  const used = new Set<string>()
  for (const picture of pictures) {
    if (!(picture.assetId > 0) || entities.some(item => item.assetId === picture.assetId))
      continue
    const kind = /场景|背景|scene|background/i.test(note) ? 'scene'
      : /产品|商品|道具|物品|product|prop/i.test(note) ? 'element' : 'role'
    const choices = entities.filter(item => !used.has(item.id))
    const named = choices.filter(item => item.name && note.includes(item.name)).sort((a, b) => note.indexOf(a.name) - note.indexOf(b.name))
    const match = named[0] || choices.find(item => item.kind === kind && !item.assetId)
      || choices.find(item => !item.assetId)
    const entity = match || { id: 'chat-' + picture.assetId, name: picture.assetName, note: '', kind }
    const next: ViralEntity = { ...entity, ...picture, width: undefined, height: undefined, target: undefined }
    if (match)
      entities[entities.indexOf(match)] = next
    else
      entities.push(next)
    used.add(next.id)
  }
  return viralChangeEntities(plan, entities)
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
  imageOnly?: boolean
}): string {
  const zh = (opts.locale || 'zh').toLowerCase().startsWith('zh')
  const shot = opts.shot
  const mapped = opts.frameOnly ? [] : viralMappedEntities(opts.entities)
  const extra = String(opts.extra || '').trim()
  if (zh) {
    const refs = opts.frameOnly
      ? '人物、场景和道具沿用上一镜末帧，不要中途换人。'
      : mapped.length
        ? mapped.map((item, index) => opts.imageOnly
            ? `${KIND_LABEL_ZH[item.kind]}以参考图${index + 1}为准${item.target?.trim() ? '（' + item.target.trim() + '）' : ''}`
            : `参考图${index + 1}替换${KIND_LABEL_ZH[item.kind]}「${item.name}」`).join('，') + '。只替换指定对象，保持其外形和比例，按真实身体结构自然完成动作。'
        : opts.imageOnly ? '可重新设计主体与场景，按分镜保留叙事节奏。' : '保留原片的主体动作、场景、运镜和节奏。'
    const lines = [
      opts.imageOnly || opts.frameOnly ? '按分镜顺序拍摄，保留指定的动作和镜头节奏。' : `复刻原片 ${shot.start}-${shot.end}s 这一段，景别、运镜和节奏与原片一致。`,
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
      ? mapped.map((item, index) => opts.imageOnly ? `Use reference image ${index + 1} for the ${KIND_LABEL_EN[item.kind]}` : `reference image ${index + 1} replaces the ${KIND_LABEL_EN[item.kind]} "${item.name}"`).join('; ') + '. Preserve species, appearance and proportions. Adapt the action to the subject’s anatomy.'
      : opts.imageOnly ? 'Reinterpret the subjects and settings while preserving the story rhythm.' : 'Preserve the original actions, setting, camera motion and timing.'
  const lines = [
    opts.imageOnly || opts.frameOnly ? 'Follow the storyboard in order, preserving actions and pacing.' : `Recreate the ${shot.start}-${shot.end}s segment from the original. Match its framing, camera move and pacing.`,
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

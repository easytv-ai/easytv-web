import type { GenerationModel, ModelPromoFields } from '~/types/creative'

type PricedModel = ModelPromoFields & {
  points_per_unit: number
  member_points_per_unit: number
}

/** Token 报价是分项费率，points_per_unit 仅表示预扣上限。 */
export function tokenRateLabel(model: Pick<GenerationModel, 'token_pricing'>, t: (key: string) => string, full = false) {
  const q = model.token_pricing
  const keys = ['p', 'c', 'cr', 'cc', 'cc1h', 'cc12h', 'ai', 'ao', 'img', 'img_o']
  const lines = (q?.tiers ?? []).slice(0, full ? undefined : 1).map((tier) => {
    const rates = keys.filter(key => tier.rates[key] != null && (full || ['p', 'c', 'ai', 'ao'].includes(key)))
      .map(key => `${t('tokenBilling.' + key)} ${tier.rates[key]}`).join(' · ')
    return full && q && q.tiers.length > 1 ? `${tier.when || t('tokenBilling.other')} → ${rates}` : rates
  })
  if (full && q?.peak)
    lines.push(`${t(q.workday ? 'tokenBilling.workday' : 'tokenBilling.daily')} ${q.peak_hours} ×${q.peak} (UTC+8)`)
  if (full && q?.audio_exclusive)
    lines.push(t('tokenBilling.exclusive'))
  if (full)
    lines.push(t('tokenBilling.note'))
  return [t('tokenBilling.unit') + ' (' + t('积分') + ')', ...lines].join(full ? '\n' : ' · ')
}

function num(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** 促销是否生效：以服务端算好的 effective_* 为准（含活动价，避免只认模型自己的 promo_points） */
export function modelPromoActive(model: PricedModel | null | undefined): boolean {
  if (!model)
    return false
  const origin = num(model.points_per_unit)
  const eff = num(model.effective_points_per_unit)
  if (eff && origin && eff < origin)
    return true
  return Boolean(model.promo_active && num(model.promo_points_per_unit) && num(model.promo_points_per_unit) < origin)
}

/** 划线价（原价）：会员看会员价，否则标准价；会员价为 0 时回落到标准价 */
export function listedUnitPrice(model: PricedModel, isMember: boolean): number {
  const member = num(model.member_points_per_unit)
  return isMember && member ? member : num(model.points_per_unit)
}

/**
 * 实际扣费单价：优先服务端的 effective_*（促销期内取 min(标准价/会员价, 促销价)），
 * 老接口没有这些字段时按原逻辑取会员价 / 标准价。
 */
export function effectiveUnitPrice(model: PricedModel, isMember: boolean): number {
  const eff = isMember ? num(model.effective_member_points_per_unit) : num(model.effective_points_per_unit)
  if (eff)
    return eff
  return listedUnitPrice(model, isMember)
}

/** 促销展示：促销价、划线原价、标签；未促销或促销价不低于原价时返回 null */
export function modelPromoDisplay(model: PricedModel, isMember: boolean): { price: number, origin: number, label: string } | null {
  if (!modelPromoActive(model))
    return null
  const price = effectiveUnitPrice(model, isMember)
  const origin = listedUnitPrice(model, isMember)
  if (!price || !origin || price >= origin)
    return null
  const label = String(model.campaign_promo_label || model.promo_label || '').trim()
  return { price, origin, label }
}

/**
 * 与服务端 EstimateTaskPoints 按秒计费同一口径：时长截成整数，不足 1 秒按 5 秒。
 * 对应 billing.go paramInt(..., 5) 后再把 <1 抬到 5。
 */
export function estimateSecondDuration(seconds: number, fallback = 5): number {
  const n = Math.trunc(Number(seconds) || 0)
  return n >= 1 ? n : fallback
}

/** 与 model_price.price_factors 同结构：相对基准档的倍率 */
export type PriceFactors = {
  resolution?: Record<string, number>
  video_input?: Record<string, number>
  video_input_ratio?: number
  /** 大于 0 时，参考视频倍率 = (1 + 该值 / 秒数) × video_input[分辨率] */
  video_input_add_seconds?: number
  /** 为真时，参考视频按自身秒数并进计费时长：计费秒数 = 输出秒数 + 参考视频秒数 */
  video_input_bill_seconds?: boolean
  /** 带参考图时再乘的倍率；没有则按 1 */
  reference_image_ratio?: number
  /** 大于 0 时，参考图倍率 = (1 + 该值 / 秒数) × reference_image_ratio */
  reference_image_add_seconds?: number
  reference_image_without_video?: boolean
  /** 输出带音频（params.audio / generate_audio 为真）时再乘的倍率 */
  audio_output_ratio?: number
  /** 输入图相对基准输出价的加法倍率：每张输入图 += 该值 */
  image_input_ratio?: number
  /** 图片输出尺寸档倍率，如 { "1K": 1, "2K": 2 } */
  image_output_tier?: Record<string, number>
  image_quality?: Record<string, number>
}

/** 720 / 720p / 2k → 720P / 2K，与服务端 NormalizePriceResolution 一致 */
export function normalizePriceResolution(raw: string): string {
  const value = String(raw || '').trim().toUpperCase()
  if (!value)
    return ''
  if (value.endsWith('K') && /^\d+K$/.test(value))
    return value
  const digits = value.endsWith('P') ? value.slice(0, -1) : value
  if (/^\d+$/.test(digits) && Number(digits) > 0)
    return `${digits}P`
  return ''
}

function factorAt(table: Record<string, number> | undefined, key: string): number {
  if (!table || !key)
    return 0
  const hit = Number(table[key])
  return Number.isFinite(hit) && hit > 0 ? hit : 0
}

function wanBillsReferenceSeconds(modelName: string) {
  const name = String(modelName || '').trim().toLowerCase()
  return name === 'wan3.0-video' || name === 'wan3.0-video-prime'
}

function hasVideoInputFactor(factors: PriceFactors) {
  if (Number(factors.video_input_ratio) > 0 || Number(factors.video_input_add_seconds) > 0)
    return true
  return Object.values(factors.video_input || {}).some(value => Number(value) > 0)
}

/** 计费秒数 = 输出秒数 + 参考视频秒数。参考秒数四舍五入，和资产时长同一口径。 */
function referenceSecondsFactor(outputSeconds: number, inputSeconds: number) {
  const out = outputSeconds >= 1 ? Math.trunc(outputSeconds) : 5
  if (!(inputSeconds > 0))
    return 1
  // 已知参考视频时长四舍五入后至少计 1 秒，与 referenceVideoSeconds 一致。
  return (out + Math.max(1, Math.round(inputSeconds))) / out
}

/** 参考图倍率：reference_image_ratio（没有按 1）；有 add_seconds 时 = (1 + 该值 / 秒数) × ratio。与服务端 referenceImageFactor 一致。 */
function referenceImageFactorOf(factors: PriceFactors, seconds: number): number {
  const ratioRaw = Number(factors.reference_image_ratio)
  const ratio = ratioRaw > 0 ? ratioRaw : 1
  const add = Number(factors.reference_image_add_seconds) || 0
  if (add > 0) {
    const sec = seconds >= 1 ? seconds : 5
    return (1 + add / sec) * ratio
  }
  return ratio
}

/**
 * 相对基准单价的倍率。没表、没对上的分辨率按 1。
 * 有参考视频时再乘 video_input[分辨率]，没有该档就用 video_input_ratio。
 * video_input_add_seconds > 0 时改为 (1 + 该值 / 秒数) × 该档系数。
 * video_input_bill_seconds（万相 3.0）改为计费秒数 = 输出秒数 + 参考视频秒数。
 * 有参考图再乘 reference_image_ratio（含 add_seconds），输出带音频再乘 audio_output_ratio。
 */
export function priceFactorOf(factors: PriceFactors | null | undefined, resolution = '', hasVideoInput = false, durationSeconds = 0, inputSeconds = 0, modelName = '', imageInputs: number | boolean = 0, hasAudioOutput = false): number {
  if (!factors && !(hasVideoInput && wanBillsReferenceSeconds(modelName)))
    return 1
  const key = normalizePriceResolution(resolution)
  const resolutionFactor = factorAt(factors?.resolution, key)
  let mult = resolutionFactor || 1
  if (hasVideoInput) {
    const billSeconds = Boolean(factors?.video_input_bill_seconds)
      || (wanBillsReferenceSeconds(modelName) && !(factors && hasVideoInputFactor(factors)))
    if (billSeconds) {
      mult *= referenceSecondsFactor(durationSeconds, inputSeconds)
    }
    else if (factors) {
      let input = factorAt(factors.video_input, key)
      if (!input && !(Number(factors.video_input_ratio) > 0) && !key) {
        const base = Object.entries(factors.resolution || {}).find(([, ratio]) => Math.abs(Number(ratio) - 1) < 1e-6)
        if (base)
          input = factorAt(factors.video_input, base[0])
      }
      if (!input && Number(factors.video_input_ratio) > 0)
        input = Number(factors.video_input_ratio)
      const add = Number(factors.video_input_add_seconds) || 0
      if (add > 0) {
        const sec = durationSeconds >= 1 ? durationSeconds : 5
        mult *= (1 + add / sec) * (input || 1)
      }
      else if (input) {
        mult *= input
      }
    }
  }
  const images = Number(imageInputs)
  if (images > 0 && factors && !(hasVideoInput && factors.reference_image_without_video)) {
    mult *= referenceImageFactorOf(factors, durationSeconds)
    if (durationSeconds > 0 && Number(factors.image_input_ratio) > 0)
      mult += Number(factors.image_input_ratio) * images / durationSeconds
  }
  if (hasAudioOutput && factors && Number(factors.audio_output_ratio) > 0)
    mult *= Number(factors.audio_output_ratio)
  return mult > 0 ? mult : 1
}

/** 与服务端 ScalePoints 一致：贴近整数就取整数，否则向上取整 */
export function scalePoints(points: number, factor: number): number {
  if (!(points > 0) || !(factor > 0) || Math.abs(factor - 1) < 1e-9)
    return points
  const scaled = points * factor
  const nearest = Math.round(scaled)
  if (Math.abs(scaled - nearest) < 1e-6)
    return Math.max(1, nearest)
  const out = Math.ceil(scaled - 1e-9)
  return out < 1 ? 1 : out
}

/** 与服务端 EstimateTaskPoints 一致：按秒计费的模型 = 单价 × 时长 × 数量，其余 = 单价 × 数量，再乘分辨率 / 参考视频倍率 */
export function estimateTaskPoints(unitPrice: number, unit: string, count: number, durationSeconds = 0, factor = 1): number {
  const n = Math.max(1, Math.floor(count) || 1)
  // 每张/条独立提交、独立向上取整，再汇总。
  const raw = unit === 'second' ? unitPrice * Math.max(0, durationSeconds) : unitPrice
  return scalePoints(raw, factor) * n
}

/** 解析 "1024x1024" / "2048*2048" 形式的尺寸；认不出返回 null。与服务端 parseImageSize 一致。 */
function parseImageSize(value: string): [number, number] | null {
  const at = value.indexOf('x')
  if (at < 0)
    return null
  const w = Number(value.slice(0, at).trim())
  const h = Number(value.slice(at + 1).trim())
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0)
    return null
  return [w, h]
}

/**
 * 将图片尺寸归一到 0.5K / 1K / 2K / 4K。
 * size 形如 "1024x1024" / "2048*2048" / "2k"，解析出的宽高优先于传入的 width/height。
 * 与服务端 NormalizePriceImageTier 一致。
 */
export function normalizePriceImageTier(size: string, width = 0, height = 0): string {
  const value = String(size || '').trim().toLowerCase().replace(/\*/g, 'x').replace(/×/g, 'x')
  if (value === '0.5k' || value === '512')
    return '0.5K'
  if (value.includes('4k'))
    return '4K'
  if (value.includes('2k'))
    return '2K'
  let w = Math.floor(Number(width) || 0)
  let h = Math.floor(Number(height) || 0)
  const parsed = parseImageSize(value)
  if (parsed) {
    w = parsed[0]
    h = parsed[1]
  }
  if (w === 512 && h === 512)
    return '0.5K'
  if (w >= 3840 || h >= 3840 || w * h >= 8_000_000)
    return '4K'
  if (w > 0 && h > 0 && w * h >= UPSCALE_BILL_BASELINE)
    return '2K'
  // 2560x1440 这类宽屏 2K 不到 400 万像素，按长边算（与服务端 NormalizePriceImageTier 一致）
  if (w >= 2048 || h >= 2048)
    return '2K'
  return '1K'
}

/**
 * 图片任务计费用的尺寸：显式给了 size 就用它；没给而清晰度选了 2K 时，服务端会按 2K 尺寸提交，
 * 这里也按 2K 档报价。gpt-image / dall-e 系只有固定尺寸，清晰度不改变档位。
 */
export function imageBillSize(modelName: string, size: unknown, clarity: unknown): string {
  const explicit = typeof size === 'string' ? size.trim() : ''
  if (explicit)
    return explicit
  const level = String(clarity || '').trim().toUpperCase()
  const name = String(modelName || '').toLowerCase().split('/').pop() || ''
  if (name === 'seedream-5.0-lite')
    return '2K'
  if (name === 'gemini-3.1-flash-image' && (level === '4K' || level === '0.5K'))
    return level
  if (level !== '2K' || name === 'gemini-3.1-flash-lite-image')
    return ''
  if (name.startsWith('gpt-image') || name.startsWith('chatgpt-image') || name.startsWith('dall-e'))
    return ''
  return '2K'
}

/** 智能时长（duration = -1）的预扣秒数：模型声明的最长一档，没声明按 15 秒。与服务端 smartDurationSeconds 一致。 */
export function smartDurationSeconds(durations: readonly number[] | null | undefined): number {
  const longest = Math.max(0, ...(durations ?? []).map(n => Math.trunc(Number(n) || 0)))
  return longest > 0 ? longest : 15
}

/**
 * 图片任务倍率：输出尺寸档 × 画质档+ 输入图数量 × image_input_ratio（加法）。
 * 没表按 1。与服务端 ImageChargeFactor 一致。
 */
export function imageChargeFactor(factors: PriceFactors | null | undefined, size = '', width = 0, height = 0, inputCount = 0, quality = 'medium'): number {
  if (!factors)
    return 1
  const tier = normalizePriceImageTier(size, width, height)
  const output = factorAt(factors.image_output_tier, tier) || (tier === '4K' && factorAt(factors.image_output_tier, '2K')) || 1
  let factor = output * (factorAt(factors.image_quality, quality) || 1)
  const ratio = Number(factors.image_input_ratio) || 0
  const n = Math.max(0, Math.floor(Number(inputCount) || 0))
  if (n > 0 && ratio > 0)
    factor += ratio * n
  return factor > 0 ? factor : 1
}

/** 从实际提交参数报价。GPT 无画质且指定 2K 时，网关会使用 high。 */
export function estimateImagePoints(model: PricedModel & { model: string, image_input?: string, price_factors?: PriceFactors | null }, isMember: boolean, params: Record<string, unknown> = {}, inputCount = 0, count = 1) {
  const raw = String(params.quality || '').trim().toLowerCase()
  const high = raw === 'hd' || (!raw && String(params.clarity || '').trim().toUpperCase() === '2K')
  const quality = high ? 'high' : ['low', 'high', 'xhigh', 'max'].includes(raw) ? raw : 'medium'
  const size = imageBillSize(model.model, params.size, params.clarity)
  const refs = model.image_input === 'none' ? 0 : inputCount
  const factor = imageChargeFactor(model.price_factors, size, Number(params.width), Number(params.height), refs, quality)
  return estimateTaskPoints(effectiveUnitPrice(model, isMember), 'image', count, 0, factor)
}

export function withStyleRefs(count: number, extra = 0) {
  return extra > 0 ? Math.min(10, count + extra) : count
}

/** 仅传 size 的视频按短边匹配分辨率档。 */
export function videoBillResolution(params?: Record<string, unknown>) {
  const resolution = String(params?.resolution || '').trim()
  if (resolution)
    return resolution
  const size = parseImageSize(String(params?.size || '').toLowerCase().replace(/[×*]/g, 'x'))
  return size ? `${Math.min(...size)}P` : ''
}

/** 统计输入素材里的图片张数：role 非空且不是 reference_video / reference_audio 都算。与服务端 countInputImages 一致。 */
export function countInputImages(inputs: Array<{ role?: string }> | null | undefined): number {
  let n = 0
  for (const item of inputs || []) {
    const role = String(item?.role || '').trim().toLowerCase()
    if (!role || role === 'reference_video' || role === 'reference_audio')
      continue
    n++
  }
  return n
}

/** params 里的布尔口径：true / "true" / "1" / 非 0 数字为真。与服务端 paramBool 一致。 */
export function paramBool(value: unknown): boolean {
  if (typeof value === 'boolean')
    return value
  if (typeof value === 'string')
    return value.trim().toLowerCase() === 'true' || value === '1'
  if (typeof value === 'number')
    return value !== 0
  return false
}

export function isGenerationModel(row: { type: string, model: string, abilities?: string[] }) {
  return row.type !== 'audio' || (!row.abilities?.includes('transcribe') && !/realtime|whisper|transcribe|-asr|^asr-/i.test(row.model))
}

/** 分段任务先合计 Unicode 字符数，单段无音色时服务端直接发送 prompt。 */
function audioTaskCharacters(params: Record<string, unknown>, prompt: string) {
  const parts = Array.isArray(params.segments) ? params.segments.filter(seg => typeof seg?.text === 'string' && seg.text.trim()) : []
  return parts.length > 1 || (parts.length === 1 && String(parts[0].voice || '').trim())
    ? parts.reduce((sum, seg) => sum + [...seg.text.trim()].length, 0)
    : [...prompt].length
}

type FreeModel = Pick<GenerationModel, 'free_enabled' | 'free_quota_unit' | 'free_remaining' | 'free_day' | 'daily_free_quota'>

export function freeRemaining(row: FreeModel) {
  if (!row.free_enabled)
    return 0
  const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
  return row.free_day && row.free_day < today ? row.daily_free_quota ?? 0 : row.free_remaining ?? 0
}

export function modelFreeCovers(row: FreeModel, params: Record<string, unknown> = {}, prompt = '', count = 1) {
  if (!row.free_enabled)
    return false
  const units = row.free_quota_unit === 'character' ? audioTaskCharacters(params, prompt)
    : row.free_quota_unit === 'second' ? audioTaskSeconds(params, prompt)
      : row.free_quota_unit === 'call' ? 1 : 0
  return units > 0 && units * Math.max(1, count) <= freeRemaining(row)
}

export function freeQuotaLabel(row: FreeModel, t: (key: string, args?: Record<string, string | number>) => string) {
  const unit = row.free_quota_unit === 'character' ? 'canvas.media.characters' : row.free_quota_unit === 'second' ? '秒' : '次'
  return t('canvas.media.freeRemaining', { n: freeRemaining(row), unit: t(unit) })
}

export function estimateAudioPoints(unitPrice: number, unit: string, params: Record<string, unknown> = {}, prompt = '', count = 1) {
  if (unit === 'million_chars' || unit === 'million_seconds') {
    let usage: number
    if (unit === 'million_chars') {
      usage = audioTaskCharacters(params, prompt)
    }
    else {
      usage = audioTaskSeconds(params, prompt)
    }
    return Math.ceil(unitPrice * usage / 1_000_000) * Math.max(1, Math.floor(count) || 1)
  }
  const calls = unit === 'call' && Array.isArray(params.segments) ? Math.max(1, params.segments.length) : 1
  return estimateTaskPoints(unitPrice, unit, count * calls, audioTaskSeconds(params, prompt))
}

/** 转写按源时长预扣。语音合成按最终提示词计费，忽略客户端自报的 duration。 */
export function audioTaskSeconds(params: Record<string, unknown> = {}, prompt = '') {
  if (params.transcribe === true) {
    const duration = Number(params.duration)
    return duration > 0 ? Math.min(1200, Math.ceil(duration)) : 60
  }
  const parts = Array.isArray(params.segments)
    ? params.segments.filter(seg => typeof seg?.text === 'string' && seg.text.trim())
    : []
  if (parts.length > 1 || (parts.length === 1 && String(parts[0].voice || '').trim()))
    return estimateAudioSeconds({ segments: parts })
  return Math.max(1, Math.ceil([...prompt.trim()].length / 4))
}

/**
 * 音频缺 duration 时的秒数兜底，与服务端 audioOrVideoSeconds 同一口径：
 * 有分段按各段文本 rune 数 / 4 累加，段间加 pause（默认 0.35），总和向上取整（至少 1）；
 * 否则按 params.text 的 rune 数 / 4 向上取整（至少 1）；都没有按 5。
 */
export function estimateAudioSeconds(params: Record<string, unknown> | null | undefined): number {
  const p = params || {}
  const segments = Array.isArray(p.segments) ? p.segments : []
  if (segments.length) {
    let total = 0
    for (let i = 0; i < segments.length; i++) {
      const seg = (segments[i] && typeof segments[i] === 'object' ? segments[i] : {}) as Record<string, unknown>
      const text = typeof seg.text === 'string' ? seg.text.trim() : ''
      total += [...text].length / 4
      if (i < segments.length - 1) {
        const pause = typeof seg.pause === 'number' && seg.pause > 0 && seg.pause <= 3 ? seg.pause : 0.35
        total += pause
      }
    }
    const n = Math.ceil(total)
    return n >= 1 ? n : 1
  }
  const text = typeof p.text === 'string' ? p.text.trim() : ''
  if (text) {
    const n = Math.ceil([...text].length / 4)
    return n >= 1 ? n : 1
  }
  return 5
}

/** 约一张 2K（1024×1024 再放大 2 倍）。与 billing.go upscaleBillBaseline 一致。 */
export const UPSCALE_BILL_BASELINE = 4_000_000

/**
 * 图片高清积分，与服务端 upscaleBillPoints 同一整数口径。
 * 有原图尺寸：ceil(单价 × 宽 × 高 × 倍数² / 400 万像素)，再和倍数面积比（2→1、4→4、6→9 倍单价）取较高者。
 * 原图小于基准时不压到模型单价以下；没有尺寸时只用面积比。
 */
export function estimateUpscalePoints(unitPrice: number, width: number, height: number, scale: number, count = 1): number {
  const price = Math.floor(Number(unitPrice) || 0)
  if (price <= 0)
    return 0
  const n = Math.max(1, Math.floor(Number(count) || 0) || 1)
  const s = scale === 4 || scale === 6 ? scale : 2
  const floor = price * (s * s / 4)
  const w = Math.floor(Number(width) || 0)
  const h = Math.floor(Number(height) || 0)
  if (w <= 0 || h <= 0)
    return floor * n
  const pixels = BigInt(w) * BigInt(h) * BigInt(s) * BigInt(s)
  const base = BigInt(UPSCALE_BILL_BASELINE)
  let points = (BigInt(price) * pixels + base - 1n) / base
  if (points < BigInt(floor))
    points = BigInt(floor)
  return Number(points) * n
}

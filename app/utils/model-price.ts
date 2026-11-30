import type { ModelPromoFields } from '~/types/creative'

type PricedModel = ModelPromoFields & {
  points_per_unit: number
  member_points_per_unit: number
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
  const extra = Math.round(Number(inputSeconds) || 0)
  if (extra < 1)
    return 1
  return (out + extra) / out
}

/**
 * 相对基准单价的倍率。没表、没对上的分辨率按 1。
 * 有参考视频时再乘 video_input[分辨率]，没有该档就用 video_input_ratio。
 * video_input_add_seconds > 0 时改为 (1 + 该值 / 秒数) × 该档系数。
 * video_input_bill_seconds（万相 3.0）改为计费秒数 = 输出秒数 + 参考视频秒数。
 */
export function priceFactorOf(factors: PriceFactors | null | undefined, resolution = '', hasVideoInput = false, durationSeconds = 0, inputSeconds = 0, modelName = ''): number {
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
  const raw = unit === 'second'
    ? unitPrice * Math.max(0, durationSeconds) * n
    : unitPrice * n
  return scalePoints(raw, factor)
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
